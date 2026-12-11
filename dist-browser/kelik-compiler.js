"use strict";(()=>{var po=Object.defineProperty;var uo=(t,e,n)=>e in t?po(t,e,{enumerable:!0,configurable:!0,writable:!0,value:n}):t[e]=n;var ye=(t,e,n)=>uo(t,typeof e!="symbol"?e+"":e,n);var bi=[3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258],fo=[0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0],yi=[1,2,3,4,5,7,9,13,17,25,33,49,65,97,129,193,257,385,513,769,1025,1537,2049,3073,4097,6145,8193,12289,16385,24577],ho=[0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13],xi=class{constructor(){ye(this,"bytes",[]);ye(this,"bitBuf",0);ye(this,"bitLen",0)}write(e,n){for(this.bitBuf|=e<<this.bitLen,this.bitLen+=n;this.bitLen>=8;)this.bytes.push(this.bitBuf&255),this.bitBuf>>=8,this.bitLen-=8}writeHuff(e,n){let r=0;for(let i=0;i<n;i++)r=r<<1|e>>i&1;this.write(r,n)}finish(){return this.bitLen>0&&this.bytes.push(this.bitBuf&255),new Uint8Array(this.bytes)}};function vi(t){return t<144?[48+t,8]:t<256?[400+(t-144),9]:t<280?[t-256,7]:[192+(t-280),8]}function mo(t){for(let e=bi.length-1;e>=0;e--)if(t>=bi[e])return[257+e,t-bi[e],fo[e]];return[257,0,0]}function go(t){for(let e=yi.length-1;e>=0;e--)if(t>=yi[e])return[e,t-yi[e],ho[e]];return[0,0,0]}function bo(t){let e=new xi;e.write(1,1),e.write(1,2);let r=1<<15,i=new Int32Array(r).fill(-1),a=new Int32Array(t.length).fill(-1),s=p=>(t[p]<<10^t[p+1]<<5^t[p+2])&r-1,o=p=>{if(p+2>=t.length)return;let u=s(p);a[p]=i[u],i[u]=p},l=0;for(;l<t.length;){let p=0,u=0;if(l+2<t.length){let f=i[s(l)],h=0,b=Math.min(258,t.length-l);for(;f>=0&&l-f<=32768&&h<64;){let m=0;for(;m<b&&t[f+m]===t[l+m];)m++;if(m>=3&&m>p&&(p=m,u=l-f,m>=b))break;f=a[f],h++}}if(p>=3){let[f,h,b]=mo(p),[m,y]=vi(f);e.writeHuff(m,y),b>0&&e.write(h,b);let[x,g,T]=go(u);e.writeHuff(x,5),T>0&&e.write(g,T);for(let L=0;L<p;L++)o(l+L);l+=p}else{let[f,h]=vi(t[l]);e.writeHuff(f,h),o(l),l++}}let[c,d]=vi(256);return e.writeHuff(c,d),e.finish()}var yo=(()=>{let t=new Uint32Array(256);for(let e=0;e<256;e++){let n=e;for(let r=0;r<8;r++)n=n&1?3988292384^n>>>1:n>>>1;t[e]=n>>>0}return t})();function vo(t){let e=4294967295;for(let n=0;n<t.length;n++)e=yo[(e^t[n])&255]^e>>>8;return(e^4294967295)>>>0}function fr(t){let e=typeof t=="string"?new TextEncoder().encode(t):t,n=bo(e),r=new Uint8Array(10+n.length+8);r.set([31,139,8,0,0,0,0,0,0,255],0),r.set(n,10);let i=new DataView(r.buffer);return i.setUint32(10+n.length,vo(e),!0),i.setUint32(14+n.length,e.length>>>0,!0),r}function Ie(t,e,n=1){return{line:t,column:e,endLine:t,endColumn:e+n}}function Q(t,e,n){return{severity:"error",code:t,message:e,span:n}}function me(t,e,n){return{severity:"warning",code:t,message:e,span:n}}function fs(t){return t.some(e=>e.severity==="error")}var He="3.10",it="3.10.1",hr=["html","canvas"],xo="html",An=["OPEN_CONTACT","SUBMIT_FORM"],Cn=["TEXT","EMAIL","PASSWORD","NUMBER","TEL","DATE","SELECT","TEXTAREA"],Nn=["TEXT","EMAIL","PASSWORD","NUMBER","TEL","DATE","MONEY","BOOL","CHOICE","ENUM","URL","IMAGE","RELATION","OWNER"];var Qt=["direct","pr","queue"],On=["private","public"],mr=["github","supabase","api"],In=[{name:"TITLE",type:"string",required:!1,description:"Page title (browser tab / search result title). Missing TITLE warns (KL3009)."},{name:"DESCRIPTION",type:"string",required:!1,description:"Meta description for search engines."},{name:"LANGUAGE",type:"string",required:!1,description:'Page language, e.g. "English".'},{name:"AUTHOR",type:"string",required:!1,description:"Page author."},{name:"BUDGET",type:"string",required:!1,description:'Page-weight budget contract, e.g. "20KB" (decimal units: 1KB = 1000 bytes, 1MB = 1000000 bytes; KiB/MiB are binary). Compilation fails with KL3022 when the emitted output exceeds the budget (KL3021 when the format is invalid). A kelik.json "budget" sets the project default; a page BUDGET overrides it. Spec 3.10: append RELAXED "reason" (BUDGET "20KB" RELAXED "hero video") to downgrade an exceedance to warning KL3086 \u2014 the reason is recorded in the proof record; RELAXED without a reason is KL3088. BUDGET RELAXED "reason" alone relaxes the project default budget.'},{name:"REQUESTS",type:"string",required:!1,description:`Spec 3.10. External-request budget: the maximum number of distinct http(s) image/video URLs the page may load, e.g. REQUESTS "3". Compilation fails with KL3085 when the emitted page makes more external requests (the proof record's requests count); an invalid format is KL3087. Append RELAXED "reason" to downgrade an exceedance to warning KL3086 with the reason recorded in the proof. A kelik.json "requestBudget" sets the project default; a page REQUESTS overrides it.`},{name:"BADGE",type:"boolean",required:!1,description:'TRUE renders a small footer badge ("Built with Kelik \xB7 {size} \xB7 verified") linking to the Kelik commands page. Default FALSE; zero output cost when absent.'},{name:"TARGET",type:"string",required:!1,values:["html","canvas"],description:'Output target for this page: "html" (semantic HTML/CSS, the default since spec 2.0) or "canvas" (canvas-drawn page with semantic mirror and Reader view). The CLI --target flag overrides it; a kelik.json "target" overrides it in project builds. Any other value is error KL3024.'},{name:"EDIT",type:"boolean",required:!1,description:'TRUE enables Click-to-Edit mode (spec 2.1): the page compiles to an editable canvas page (page.edit.html) where clicking text edits it in place and Save downloads the updated .kelik source. Edit mode selects the canvas target, overriding TARGET "html" (the CLI prints a note). The CLI --edit flag enables it for one compile. Default FALSE; zero output cost when absent.'},{name:"ANALYTICS",type:"string",required:!1,description:'Spec 3.5. Google Analytics 4 measurement ID, e.g. "G-ABC123XYZ". Emits the standard gtag.js snippet in both targets and records an analytics proof claim. Anything not matching G-<letters/digits> is KL3042. Note: gtag sets cookies; add your own consent handling if your jurisdiction requires it.'},{name:"CANONICAL",type:"string",required:!1,description:`Spec 3.9. The page's canonical absolute https URL, e.g. "https://kelik.zee-developers.co.uk/forms.html". Emits <link rel="canonical"> plus Open Graph and Twitter tags derived from TITLE, DESCRIPTION and OGIMAGE, in both targets. Anything that is not an absolute https URL is KL3042.`},{name:"OGIMAGE",type:"string",required:!1,description:"Spec 3.9. Absolute https URL of the social-share image, emitted as og:image / twitter:image when CANONICAL is present. Anything that is not an absolute https URL is KL3042."}],Rn=["LocalBusiness","DrivingSchool","ProfessionalService","Store","Restaurant","HealthAndBeautyBusiness","HomeAndConstructionBusiness","AutomotiveBusiness","EducationalOrganization","MedicalBusiness","LegalService","RealEstateAgent"],Pn=[{name:"NAME",type:"string",required:!0,description:"Business name for schema.org LocalBusiness JSON-LD (KL3042 when missing)."},{name:"TYPE",type:"string",required:!1,values:[...Rn],description:'schema.org @type (default "LocalBusiness"). Other values are KL3042.'},{name:"PHONE",type:"string",required:!1,description:'Contact telephone, e.g. "+447729820644" (KL3042 when malformed).'},{name:"AREA",type:"string",required:!1,description:'Areas served, comma-separated, e.g. "Luton, Dunstable" \u2192 schema.org areaServed list.'},{name:"HOURS",type:"string",required:!1,description:'Opening hours in schema.org shorthand, e.g. "Mo-Fr 08:00-20:00" \u2192 openingHours.'},{name:"PRICE",type:"string",required:!1,description:'Price range, e.g. "\xA3\xA3" \u2192 priceRange.'},{name:"URL",type:"string",required:!1,description:"Canonical business URL (KL3003 scheme policy applies)."},{name:"EMAIL",type:"string",required:!1,description:"Contact email (KL3042 when malformed)."}],Dn=[{name:"ACTION",type:"string",required:!1,description:'Where the form delivers (spec 3.5): "web3forms" (preset for api.web3forms.com) or an https:// endpoint URL (http://localhost allowed for local testing). The generated page POSTs JSON with fetch, shows success only on a 2xx response, and includes a honeypot field bots fill and humans never see. A FORM without ACTION does not deliver enquiries and warns KL3041.'},{name:"KEY",type:"string",required:!1,description:'Web3Forms access key (public by design \u2014 it ships in the page like every Web3Forms form). May instead come from kelik.json "forms.web3formsKey". Missing or placeholder keys warn KL3041 and the form refuses to send with an honest configuration message.'},{name:"SUBJECT",type:"string",required:!1,description:"Email subject sent with Web3Forms submissions."},{name:"SUCCESS",type:"string",required:!1,description:'Message shown after a confirmed (2xx) submission. Default: "Thank you! Your message has been received."'},{name:"ERROR",type:"string",required:!1,description:'Message shown when delivery fails. Default: "Sorry \u2014 your message could not be sent. Please try again or contact us directly."'},{name:"DESTINATION",type:"string",required:!1,description:'Spec 3.10. A named delivery destination: DESTINATION "crm" "https://hooks.example.com/crm" (or DESTINATION "email" "web3forms"). Repeatable. Declaring destinations switches the form to checked routing: every INPUT must carry SEND "name,\u2026" naming declared destinations \u2014 a field sent nowhere is KL3089, a field sent to an undeclared destination is KL3090, and a malformed/duplicate DESTINATION is KL3091. The runtime POSTs each destination only its SEND fields. ACTION remains the implicit destination "action" for forms that declare no DESTINATION.'}],rt=[{name:"BACKGROUND",type:"string",required:!1,description:'Background color, e.g. "#F5F8FC".'},{name:"COLOR",type:"string",required:!1,description:'Text color, e.g. "#172B4D".'},{name:"FONT",type:"string",required:!1,description:'Font family, e.g. "Arial".'},{name:"SIZE",type:"string",required:!1,description:'Font size, e.g. "16px". On a heading rule (H1/H2/H3) it may be a fluid CSS clamp such as "clamp(41.6px,7vw,76.8px)" (spec 3.4): the size then follows the viewport width between the two bounds.'},{name:"RADIUS",type:"string",required:!1,description:'Border radius, e.g. "8px", or per-corner "24px 24px 0px 0px" (top-left top-right bottom-right bottom-left; spec 3.4).'},{name:"PADDING",type:"string",required:!1,description:'Inner spacing, e.g. "12px".'},{name:"MARGIN",type:"string",required:!1,description:'Outer spacing, e.g. "8px".'},{name:"WIDTH",type:"string",required:!1,description:`Width, e.g. "100%" or "600px". As a page-level STYLE property (spec 3.0) it sets the content column max-width instead: a px value between 480px and 1600px (default 860px; KL3026 outside that range). In an element rule or on a container it is that element's width; "62ch" (spec 3.4) measures 62 zero-glyphs of the box's font (CSS ch), and "fit" shrinks the box to its content.`},{name:"HEIGHT",type:"string",required:!1,description:'Height, e.g. "auto".'},{name:"ALIGN",type:"string",required:!1,description:'Text alignment: "left", "center" or "right".'},{name:"WEIGHT",type:"string",required:!1,description:'Font weight, e.g. "bold" or "700".'},{name:"BORDER",type:"string",required:!1,description:'Border, e.g. "1px solid #DDDDDD" (style solid | dashed | dotted; spec 3.4).'},{name:"DISPLAY",type:"string",required:!1,description:'Display mode, e.g. "block" or "flex".'},{name:"GAP",type:"string",required:!1,description:'Gap between flex/grid children, e.g. "16px". On COLUMNS it sets the column gap (default 24px); on CAROUSEL the slide gap (default 18px).'},{name:"LINEHEIGHT",type:"string",required:!1,description:'Line height, e.g. "1.5".'},{name:"STICKY",type:"string",required:!1,description:'Spec 3.0. On HEADER (rule or instance): "true" pins the header band to the top of the viewport while the page scrolls (canvas: the band and its links stay fixed; HTML: position:sticky). "false" (default) scrolls normally. Anywhere else it warns KL3025 and is ignored; other values are KL3010.'},{name:"SHADOW",type:"string",required:!1,description:'Spec 3.0. Box shadow for bands, cards, buttons and images: "none" (default), the presets "card" (strong, 0 12px 34px) or "soft" (0 6px 18px), or an explicit CSS shadow such as "0 10px 28px rgba(226,35,26,0.35)" (offset-x, offset-y, blur, optional spread, colour; spec 3.4). Anything else is KL3010.'},{name:"LETTERSPACING",type:"string",required:!1,description:'Spec 3.0. Letter spacing, e.g. "2px" or "0.18em" (KL3026 when malformed).'},{name:"TRANSFORM",type:"string",required:!1,description:'Spec 3.0. Text transform: "uppercase", "lowercase", "capitalize" or "none" (KL3010 otherwise). Visual only \u2014 the mirror keeps the authored text.'},{name:"BACKGROUNDIMAGE",type:"string",required:!1,description:"Spec 3.0. Hero background image URL for a SECTION/HEADER/FOOTER/DIV (cover-cropped behind the band's content). Pair with OVERLAY and BGALT; a missing BGALT warns KL3027. The URL follows the \xA76.3 policy (KL3003)."},{name:"OVERLAY",type:"string",required:!1,description:'Spec 3.0. Colour wash over a BACKGROUNDIMAGE: "dark" (rgba(0,0,0,0.45)), "light" (rgba(255,255,255,0.55)) or a CSS colour such as "rgba(1,10,30,0.6)" (KL3010 otherwise).'},{name:"BGALT",type:"string",required:!1,description:"Spec 3.0. Accessible description of a BACKGROUNDIMAGE, carried into the mirror and the HTML alt text exactly like an IMAGE ALT. Required in practice: BACKGROUNDIMAGE without BGALT warns KL3027."},{name:"MARGINTOP",type:"string",required:!1,description:'Spec 3.0. Top margin, e.g. "24px"; negative values such as "-70px" overlap the previous element (KL3026 when malformed).'},{name:"MARGINBOTTOM",type:"string",required:!1,description:'Spec 3.0. Bottom margin, e.g. "24px" (KL3026 when malformed).'},{name:"VISIBLE",type:"string",required:!1,description:'Spec 3.0. On CAROUSEL: slides visible at once on wide screens, "1" to "4" (default "1"; narrow screens always show one). KL3010 outside that range.'},{name:"GUTTER",type:"string",required:!1,description:'Spec 3.4. Page-level STYLE property: the minimum side gutter of the content column, e.g. "20px" (default "24px"). With WIDTH "1140px" and GUTTER "20px" the content column matches a CSS container of max-width 1180px with 20px padding.'},{name:"SPACING",type:"string",required:!1,description:'Spec 3.4. Page-level STYLE property: trailing space the renderer adds after each box, image, button and pill, e.g. "0px" for exact CSS-style spacing driven only by margins and padding. Unset keeps the legacy rhythm (10\u201318px).'},{name:"RATIOS",type:"string",required:!1,description:'Spec 3.4. On COLUMNS: column widths as a comma list of fr shares, fixed px widths or "auto" (natural content width), e.g. "1.05fr,0.95fr" or "700px,412px". Unset splits evenly.'},{name:"VALIGN",type:"string",required:!1,description:'Spec 3.4. On COLUMNS: vertical alignment of the columns against the tallest one: "top" (default), "center" or "bottom".'},{name:"JUSTIFY",type:"string",required:!1,description:'Spec 3.4. On COLUMNS with RATIOS "auto,auto": "space-between" pushes the first column to the left edge and the last to the right edge (natural widths). Default packs from the left.'},{name:"ANCHOR",type:"string",required:!1,description:`Spec 3.4. On a DIV that follows another element: "bottom" overlays the box against the previous sibling's bottom edge (like a caption card over a photo), combined with ANCHOROFFSET and INSET. The overlay does not advance the flow.`},{name:"ANCHOROFFSET",type:"string",required:!1,description:`Spec 3.4. With ANCHOR "bottom": distance from the previous sibling's bottom edge to the overlay's bottom edge, e.g. "16px".`},{name:"INSET",type:"string",required:!1,description:'Spec 3.4. With ANCHOR "bottom": left/right inset of the overlay inside the previous sibling, e.g. "16px".'},{name:"ASPECT",type:"string",required:!1,description:'Spec 3.4. On IMAGE or CAROUSEL: width/height ratio for the cover crop, e.g. "4/4.4" or "3/3.4". The image fills its width and the height follows the ratio (CSS aspect-ratio).'},{name:"ASPECTMID",type:"string",required:!1,description:"Spec 3.4. Like ASPECT, applied at viewport widths up to 1024px."},{name:"ASPECTSMALL",type:"string",required:!1,description:"Spec 3.4. Like ASPECT, applied at viewport widths up to 760px."},{name:"POSITION",type:"string",required:!1,description:'Spec 3.0/3.4. On IMAGE with a cover crop: "top", "center", "bottom", or exact CSS object-position percentages such as "50% 62%" (spec 3.4).'},{name:"ICON",type:"string",required:!1,description:"Spec 3.4. On LINK or BUTTON: URL of a small icon image drawn inside the pill/button before the text (e.g. a phone glyph). Pair with ICONSIZE."},{name:"ICONSIZE",type:"string",required:!1,description:'Spec 3.4. Icon box size for ICON, e.g. "17px" (default "17px").'},{name:"MINWIDTH",type:"string",required:!1,description:'Spec 3.4. On LINK or BUTTON: minimum pill/button width, e.g. "200px" (CSS min-width).'},{name:"SLIDEWIDTH",type:"string",required:!1,description:'Spec 3.4. On CAROUSEL: fixed slide width, e.g. "330px"; slides scroll by one card and the next card peeks in. Unset divides the width by VISIBLE.'},{name:"WRAP",type:"string",required:!1,description:'Spec 3.4. On CAROUSEL: "false" stops at the first/last page instead of wrapping around (the end buttons disable). On a DIV: "true" lays children inline, wrapping to the next line (flex-wrap). Default "true" for CAROUSEL, "false" elsewhere.'},{name:"DOTCOLOR",type:"string",required:!1,description:'Spec 3.4. On CAROUSEL: inactive dot colour, e.g. "rgba(255,255,255,0.25)".'},{name:"DOTACTIVECOLOR",type:"string",required:!1,description:'Spec 3.4. On CAROUSEL: active dot colour, e.g. "#e8262f".'},{name:"BTNBACKGROUND",type:"string",required:!1,description:"Spec 3.4. On CAROUSEL: prev/next button background colour."},{name:"BTNBORDER",type:"string",required:!1,description:'Spec 3.4. On CAROUSEL: prev/next button border, e.g. "1px solid rgba(255,255,255,0.14)".'},{name:"TRACKPAD",type:"string",required:!1,description:'Spec 3.4. On CAROUSEL: space above the slides inside the track, e.g. "6px".'},{name:"RESULTCOLOR",type:"string",required:!1,description:"Spec 3.4. On CAROUSEL: structured-caption RESULT line colour."},{name:"METACOLOR",type:"string",required:!1,description:"Spec 3.4. On CAROUSEL: structured-caption DATE line colour."},{name:"TAGBACKGROUND",type:"string",required:!1,description:"Spec 3.4. On CAROUSEL: structured-caption TAG pill background."},{name:"TAGBORDER",type:"string",required:!1,description:"Spec 3.4. On CAROUSEL: structured-caption TAG pill border."},{name:"TAGCOLOR",type:"string",required:!1,description:"Spec 3.4. On CAROUSEL: structured-caption TAG pill text colour."},{name:"NAME",type:"string",required:!1,description:"Spec 3.4. On SLIDE: structured caption name line (with RESULT, DATE, TAG). On INPUT it stays the field label."},{name:"RESULT",type:"string",required:!1,description:"Spec 3.4. On SLIDE: structured caption result line under NAME."},{name:"DATE",type:"string",required:!1,description:"Spec 3.4. On SLIDE: structured caption date text (left of the meta row)."},{name:"TAG",type:"string",required:!1,description:"Spec 3.4. On SLIDE: structured caption tag pill text (right of the meta row)."},{name:"OPTIONS",type:"string",required:!1,description:'Spec 3.4. On INPUT TYPE "SELECT": choices separated by "|", e.g. "Luton|Dunstable|Other".'},{name:"LABELSIZE",type:"string",required:!1,description:'Spec 3.4. On INPUT: field label font size, e.g. "14.72px".'},{name:"MARKER",type:"string",required:!1,description:'Spec 3.4. On LIST: "check" draws green check circles instead of bullets.'},{name:"STROKE",type:"string",required:!1,description:'Spec 3.4. On TEXT or a heading style: outline-only text, e.g. "2px #0b4fc0" (CSS -webkit-text-stroke with transparent fill).'},{name:"GLOW",type:"string",required:!1,description:`Spec 3.4. On a card DIV: a radial glow clipped to the card's top-right corner, e.g. "rgba(43,127,255,0.35)".`},{name:"BORDERLEFT",type:"string",required:!1,description:'Spec 3.4. Left border only, e.g. "1px solid rgba(255,255,255,0.07)" (CSS border-left).'},{name:"BORDERRIGHT",type:"string",required:!1,description:"Spec 3.4. Right border only (CSS border-right)."},{name:"BORDERTOP",type:"string",required:!1,description:"Spec 3.4. Top border only (CSS border-top)."},{name:"BORDERBOTTOM",type:"string",required:!1,description:"Spec 3.4. Bottom border only (CSS border-bottom). On the HEADER rule it draws the header's bottom rule."},{name:"BLUR",type:"string",required:!1,description:'Spec 3.4. Backdrop blur radius for a translucent band (sticky header, overlay card), e.g. "12px" (CSS backdrop-filter: blur). Canvas samples what is behind the band.'},{name:"ACTIVEBACKGROUND",type:"string",required:!1,description:'Spec 3.4. On the LINK rule: background of the active navigation link, e.g. "rgba(43,127,255,0.18)".'},{name:"COLUMNS",type:"string",required:!1,description:'Spec 3.4. On FORM: field grid column count, "1" or "2" (default "1"). Pair with INPUT FULL "true" for full-width fields.'},{name:"FULL",type:"string",required:!1,description:'Spec 3.4. On INPUT inside a 2-column FORM: "true" spans both columns.'},{name:"CLASS",type:"string",required:!1,description:`Spec 3.4. Apply style classes from STYLES: CLASS "card featured" (later classes win over earlier ones; the element's own props win over all classes). Unknown class is KL3043.`},{name:"LIFT",type:"string",required:!1,description:'Spec 3.4. Vertical lift in px, e.g. "2px": the element (and its contents) rises by this much \u2014 normally inside a class HOVER/ACTIVE variant (CSS transform: translateY). Both targets animate it.'},{name:"MARGINLEFT",type:"string",required:!1,description:"Spec 3.4. Left margin in px (CSS margin-left)."},{name:"MARGINRIGHT",type:"string",required:!1,description:"Spec 3.4. Right margin in px (CSS margin-right)."},{name:"FONTSTYLE",type:"string",required:!1,description:'Spec 3.4. Font style: "italic" | "normal" (CSS font-style).'},{name:"NOWRAP",type:"string",required:!1,description:'Spec 3.4. Keep text on one line: "true" | "false" (CSS white-space: nowrap).'},{name:"ELLIPSIS",type:"string",required:!1,description:'Spec 3.4. Truncate overflowing NOWRAP text with an ellipsis: "true" | "false" (CSS text-overflow: ellipsis).'},{name:"OVERFLOW",type:"string",required:!1,description:'Spec 3.4. Clip children to the box: "hidden" | "visible" (CSS overflow).'},{name:"MINHEIGHT",type:"string",required:!1,description:"Spec 3.4. Minimum box height in px (CSS min-height)."},{name:"DISABLED",type:"string",required:!1,description:'Spec 3.4. Disable a BUTTON/LINK/INPUT (dimmed, not clickable): "true" | "false".'},{name:"HIDE",type:"string",required:!1,description:'Spec 3.4. Hide at a breakpoint: "small" (<=760px) | "mid" (<=1024px) (CSS display: none in a media query).'},{name:"PADDINGSMALL",type:"string",required:!1,description:"Spec 3.4. PADDING override at <=760px."},{name:"SIZESMALL",type:"string",required:!1,description:"Spec 3.4. Font-size override at <=760px."},{name:"WIDTHSMALL",type:"string",required:!1,description:"Spec 3.4. WIDTH override at <=760px."},{name:"HEIGHTSMALL",type:"string",required:!1,description:"Spec 3.4. HEIGHT override at <=760px (e.g. a logo plate that shrinks on small screens)."},{name:"BGSIZE",type:"string",required:!1,description:'Spec 3.4. Background-image fit on a box with BACKGROUND-IMAGE: "cover" | "contain" (CSS background-size).'},{name:"ID",type:"string",required:!1,description:'Spec 3.7. Element identity for interactions: ONCLICK "TOGGLE <id>" shows/hides this element. Ids start with a letter and use letters, digits, - and _; duplicates are KL3047.'},{name:"REVEAL",type:"string",required:!1,values:["fade","slide","zoom"],description:'Spec 3.7. Animate this element in when it scrolls into view: "fade", "slide" or "zoom". Content is fully visible without JavaScript and under prefers-reduced-motion. Other values are KL3048.'},{name:"SHOWIF",type:"string",required:!1,description:'Spec 3.7. Inside a FORM: show this element only while another field matches, e.g. SHOWIF "Experience EQUALS Yes" (operators EQUALS, NOTEQUALS, EMPTY, NOTEMPTY). Hidden fields are disabled so they never submit. Unknown fields are KL3047.'},{name:"OPEN",type:"string",required:!1,description:'Spec 3.7. On a TOGGLE target: "true" starts it visible (default: TOGGLE targets start hidden). On ACCORDION: the 1-based initially open item.'},{name:"HIDDEN",type:"string",required:!1,description:'Spec 3.7. "true" starts this element hidden (revealed by ONCLICK "SHOW <id>"). The content stays in the mirror and the HTML source.'},{name:"ARIA",type:"string",required:!1,description:'Spec 3.7. Accessible label (aria-label) for this element, e.g. ARIA "Main navigation" on a NAV when the page has several (KL3053 warns without it).'},{name:"BGPOSITION",type:"string",required:!1,description:'Spec 3.4. Background-image position, e.g. "50% 30%" (CSS background-position).'},{name:"FOCUSCOLOR",type:"string",required:!1,description:"Spec 3.4. Focus ring colour for INPUT/BUTTON/LINK (CSS outline colour on :focus)."},{name:"FOCUSRING",type:"string",required:!1,description:'Spec 3.7. "always" shows the focus ring on pointer focus too; default is keyboard-only (:focus-visible), so clicks show no border.'},{name:"UNDERLINE",type:"string",required:!1,description:'Spec 3.4. On LINK (rule or element): "true" (default) underlines plain links, "false" removes the underline (CSS text-decoration).'},{name:"ICONGAP",type:"string",required:!1,description:"Spec 3.4. Gap in px between a LINK/BUTTON icon and its label (default 12.4px: 10px flex gap + 0.15em)."},{name:"POSITIONMID",type:"string",required:!1,description:'Spec 3.4. IMAGE object-position override at 761-1024px, e.g. "50% 58%".'},{name:"POSITIONSMALL",type:"string",required:!1,description:"Spec 3.4. IMAGE object-position override at <=760px."}],wt=["H1","H2","H3","P","TEXT","ITEM","CODE","CELL","HEADER","NAV","MAIN","SECTION","FOOTER","DIV","LIST","TABLE","SIDEBAR","ROW","COLUMNS","CAROUSEL","CALLBAR","IMAGE","LINK","BUTTON","INPUT","VIDEO","FORM","SLIDE","DATATABLE","DATAFORM","DATASTATS","USE","INCLUDE","SLOT","PAGES","TABS","TAB","ACCORDION","MODAL","COUNTDOWN","OPENHOURS","PLAYGROUND","PRESET","EFFECT"],en=["primary","dark","outline","pill"],Si=["none","card","soft"],Ei=["uppercase","lowercase","capitalize","none"],$n=["top","center","bottom"];function Ln(t,e,n){return{name:t,kind:"leaf",props:[],example:e,description:n}}var ko=[{name:"SIZE",type:"string",required:!1,description:'Spec 3.7. Visual size override for this heading only, e.g. SIZE "20px" or a clamp(...). Lets an H2 keep H3 size so the accessible outline need not change the design.'},{name:"WEIGHT",type:"string",required:!1,description:'Spec 3.7. Font weight override for this heading, e.g. WEIGHT "900".'},{name:"COLOR",type:"string",required:!1,description:"Spec 3.7. Text colour override for this heading."},{name:"ALIGN",type:"string",required:!1,description:"Spec 3.7. Text alignment override: left, center or right."},{name:"MARGINTOP",type:"string",required:!1,description:"Spec 3.7. Top margin override for this heading."},{name:"MARGINBOTTOM",type:"string",required:!1,description:"Spec 3.7. Bottom margin override for this heading."},{name:"FONT",type:"string",required:!1,description:"Spec 3.7. Font family override for this heading."},{name:"CLASS",type:"string",required:!1,description:"Spec 3.7. Apply style classes from STYLES to this heading (SIZE/WEIGHT/COLOR/ALIGN/FONT/margins from the class; the heading's own props win)."}];function ki(t,e,n){return{name:t,kind:"leaf",props:ko,example:e,description:n}}function Bt(t,e,n){return{name:t,kind:"container",props:[],children:[...wt],example:e,description:n}}var tn=[{name:"PAGE",kind:"page",props:[],children:["HEAD","STYLE","BODY","SCRIPT","ACCOUNT","DATA","ACTION","PAYMENT","FUNCTION","SCHEDULE","ON","API","COMPONENT","LAYOUT","BUSINESS","FONT","STYLES"],example:`PAGE "Home"
BODY
    H1 "Hello"
END BODY
END PAGE`,description:"Root block. Exactly one per file. Takes an optional quoted page name; closed by END PAGE."},{name:"HEAD",kind:"block",props:In,example:`HEAD
    TITLE "Home"
END HEAD`,description:"Page metadata. Property lines only; closed by END HEAD."},{name:"STYLE",kind:"block",props:rt,example:`STYLE
    BACKGROUND "#F5F8FC"
    BUTTON
        BACKGROUND "#1677FF"
    END
END STYLE`,description:"Global style properties plus per-element rules (an element keyword line opens a rule block closed by END). Closed by END STYLE."},{name:"STYLES",kind:"block",props:[],children:["CLASS"],example:`STYLES
    CLASS "card"
        PADDING "20px"
        RADIUS "16px"
        HOVER
            LIFT "2px"
        END
        MOBILE
            PADDING "14px"
        END
    END
END STYLES`,description:`Class library (spec 3.4): reusable named style bundles applied with CLASS "card" on elements. A page-level block (direct child of PAGE or LAYOUT); kelik.json "styles" adds project classes shared by every page. Cascade: EXTENDS base, then classes in listed order (later wins), then the element's own props. CLASS blocks hold style props plus HOVER/ACTIVE/FOCUS state variants and MOBILE (\u2264760px) / TABLET (761\u20131024px) breakpoint variants, identical on both targets. Unknown class is KL3043; unused page class warns KL3046.`},{name:"CLASS",kind:"block",props:rt,example:`CLASS "btn-primary" EXTENDS "btn"
    BACKGROUND "#03409e"
END`,description:'One style class inside STYLES (spec 3.4). CLASS "name" [EXTENDS "base"] opens the block; style prop lines follow (the STYLE property set, TOKEN references allowed), then optional HOVER/ACTIVE/FOCUS/MOBILE/TABLET variant blocks. Closed by END. Composition: EXTENDS merges the base class under this one (cycles are KL3044).'},{name:"BODY",kind:"block",props:[],children:[...wt],example:`BODY
    H1 "Hello"
END BODY`,description:"Page content. Required (KL3012 when missing); closed by END BODY."},{name:"SCRIPT",kind:"block",props:[],example:`SCRIPT
END SCRIPT`,description:"Reserved raw lines, stored in the AST and never executed or emitted in v1.0. Closed by END SCRIPT."},ki("H1",'H1 "Main heading"','Top-level heading. Takes one quoted string on the same line, or block form (spec 3.1) with a TEXT line plus ACCENT lines colouring exact substrings: H1 / TEXT "LEARN. DRIVE. SUCCEED." / ACCENT "DRIVE." "#1B5FD9" / END. An ACCENT segment that does not occur in TEXT (in order, non-overlapping) or has an invalid colour is KL3028. The plain text used by the mirror, proof and screen readers is always the TEXT string. Spec 3.7: block form also accepts style override lines (SIZE/WEIGHT/COLOR/ALIGN/MARGINTOP/MARGINBOTTOM/FONT/CLASS) so the accessible heading level can keep its visual size.'),ki("H2",'H2 "Section heading"',"Second-level heading. One quoted string, or the spec 3.1 block form with TEXT + ACCENT lines (see H1)."),ki("H3",'H3 "Sub heading"',"Third-level heading. One quoted string, or the spec 3.1 block form with TEXT + ACCENT lines (see H1)."),Ln("P",'P "A paragraph of text."',"Paragraph. Takes one quoted string."),Ln("TEXT",'TEXT "Inline text"',"Plain text line. Takes one quoted string."),Ln("ITEM",'ITEM "First item"',"List item. Only renders inside LIST (KL3010 elsewhere). Takes one quoted string."),Ln("CODE",'CODE "PAGE \\"Hello\\"\\nBODY"',"Code sample, rendered in monospace in a bordered box. Takes one quoted string; use \\n for line breaks. The text is never executed. Block form (CODE \u2026 END) takes TEXT plus TITLE/HIGHLIGHT and style overrides (CLASS, SIZE, PADDING, COLOR, BACKGROUND, RADIUS, LINEHEIGHT, FONT, MARGINTOP, MARGINBOTTOM) so a code window can shrink on small screens."),Ln("CELL",'CELL "Lightweight"',"Table cell. Only renders inside ROW (KL3020 elsewhere). Takes one quoted string."),Bt("HEADER",`HEADER
    H1 "Site name"
END`,'Page header container. With a BACKGROUND (rule or instance props) it is a full-bleed band: the background spans the viewport width, the content stays in the content column. STICKY "true" pins it while scrolling (spec 3.0). On screens narrower than 760px a header with a NAV collapses to a hamburger menu (spec 3.1): brand (shrunk to fit, never clipped), menu button, and the NAV links plus any pill CTA inside the opened panel; the mirror and Reader view always expose the same links. Containers accept leading style prop lines (BACKGROUND, PADDING, \u2026) that style that one instance.'),Bt("NAV",`NAV
    LINK
        TEXT "Home"
        URL "/"
    END
END`,"Navigation container, typically holding LINK blocks. Inside HEADER it becomes the hamburger panel on narrow screens (spec 3.1); elsewhere on narrow screens its links lay out as a tidy wrapped chip row instead of a ragged multi-line wrap."),Bt("MAIN",`MAIN
    SECTION
        P "Content"
    END
END`,"Main content container. Transparent for layout: SECTION bands inside MAIN still bleed full-width (spec 3.0)."),Bt("SECTION",`SECTION
    H2 "Services"
END`,"Content section container. With a BACKGROUND it is a full-bleed band at page level (background edge-to-edge, content in the column); nested inside COLUMNS or a DIV it renders as an inset card instead. BACKGROUNDIMAGE + OVERLAY + BGALT make a hero band (spec 3.0)."),Bt("FOOTER",`FOOTER
    P "Copyright 2026"
END`,"Page footer container. With a BACKGROUND it is a full-bleed band like SECTION (spec 3.0)."),Bt("DIV",`DIV
    P "Grouped content"
END`,"Generic grouping container. Leading style props (BACKGROUND, BORDER, RADIUS, PADDING, SHADOW, WIDTH, \u2026) make it a card; COLOR/SIZE/ALIGN on a DIV are inherited by its text."),{name:"COLUMNS",kind:"container",props:[],children:["DIV","SECTION"],example:`COLUMNS
    DIV
        H3 "One"
        P "First column."
    END
    DIV
        H3 "Two"
        P "Second column."
    END
END`,description:"Side-by-side columns (spec 3.0). Holds 2\u20134 column children, each a DIV or SECTION with its own content; fewer, more, or non-container children warn KL3025 and still render. Columns are equal width with a 24px gap (GAP style prop changes it), side by side at 760px viewport and wider; below that they stack, except that fixed-width children (WIDTH style prop) flow into wrapped rows and four plain (unstyled) children form a 2x2 grid (spec 3.1). Reading/focus order is column order. Equal widths only in 3.0."},{name:"CAROUSEL",kind:"container",props:[],children:["SLIDE"],example:`CAROUSEL
    SLIDE
        SOURCE "/photos/one.jpg"
        ALT "First pass"
        CAPTION "Jobin \u2014 Passed in Leighton Buzzard"
    END
    SLIDE
        SOURCE "/photos/two.jpg"
        ALT "Second pass"
    END
END`,description:'Image carousel (spec 3.0): SLIDE children with prev/next arrows, dots and 5-second auto-advance (paused on hover/focus; arrow keys work when a control is focused). HEIGHT (rule or instance) sets the uniform slide-image height with cover cropping; VISIBLE "3" shows three slides at once on wide screens (one on narrow). Non-SLIDE children warn KL3025.'},{name:"CALLBAR",kind:"container",props:[],children:["LINK","BUTTON"],example:`CALLBAR
    LINK
        TEXT "Call 07729 820644"
        URL "tel:+447729820644"
        BACKGROUND "#D90416"
    END
    LINK
        TEXT "WhatsApp"
        URL "https://wa.me/447729820644"
        BACKGROUND "#1FAA55"
    END
END`,description:'Sticky mobile call bar (spec 3.1): a bottom-fixed row of LINK/BUTTON actions shown only on screens narrower than 760px (canvas: drawn fixed above the scrolling page; HTML: position:fixed in a max-width media query). Direct child of BODY; 2-4 actions share the bar width equally. Non-LINK/BUTTON children or a nested CALLBAR warn KL3029. The mirror and Reader view expose the same links as a "Quick contact" navigation landmark. Page content gains bottom padding so the bar never covers the footer.'},Bt("LIST",`LIST
    ITEM "One"
    ITEM "Two"
END`,"List container; ITEM children render as list items."),{name:"TABLE",kind:"container",props:[],children:["ROW"],example:`TABLE
    ROW
        CELL "Feature"
        CELL "Meaning"
    END
    ROW
        CELL "Lightweight"
        CELL "356 bytes"
    END
END`,description:"Data table. Children are ROW blocks of CELL leaves; the first ROW renders as the header row. Non-ROW children are KL3020 and render as plain stacked content (v1.0 compatibility)."},{name:"ROW",kind:"container",props:[],children:["CELL"],example:`ROW
    CELL "One"
    CELL "Two"
END`,description:"Table row. Only meaningful inside TABLE (KL3020 elsewhere). CELL children are its columns."},{name:"SIDEBAR",kind:"container",props:[],children:["H3","LINK"],example:`SIDEBAR
    H3 "Tutorial"
    LINK
        TEXT "Home"
        URL "/"
        ACTIVE TRUE
    END
END`,description:`Tutorial sidebar. As a direct child of BODY it becomes the page's left column (H3 group headings + LINK chapter links; ACTIVE TRUE highlights the current chapter). On narrow screens it collapses behind a "Chapters" toggle, closed by default, so the article is not pushed below a link dump (spec 3.1); the mirror and Reader view keep every link. Other children are KL3020.`},{name:"IMAGE",kind:"propBlock",props:[{name:"SOURCE",type:"string",required:!0,description:"Image URL or path (http:, https: or relative)."},{name:"ALT",type:"string",required:!1,description:"Alternative text for accessibility (KL3014 when missing)."},{name:"WIDTH",type:"string",required:!1,description:'Display width, e.g. "600px". The image never exceeds its column width; aspect ratio is preserved unless HEIGHT is set.'},{name:"HEIGHT",type:"string",required:!1,description:'Display height, e.g. "340px". With HEIGHT the image fills the box with cover cropping (uniform card/slider images); without it the natural aspect ratio is kept (spec 3.0). "auto" keeps the aspect ratio.'},{name:"RADIUS",type:"string",required:!1,description:'Corner radius, e.g. "12px" (spec 3.0; px/em/rem/% \u2014 KL3026 otherwise). A TEXT line after the IMAGE is the caption pattern.'},{name:"POSITION",type:"string",required:!1,description:'Cover-crop anchor: "top", "center" (default), "bottom", or exact percentages such as "50% 62%" (spec 3.4; KL3010 otherwise).'},{name:"POSITIONMID",type:"string",required:!1,description:'Spec 3.4. POSITION override at viewport widths 761-1024px, e.g. "50% 58%".'},{name:"POSITIONSMALL",type:"string",required:!1,description:"Spec 3.4. POSITION override at viewport widths up to 760px."},{name:"WIDTHSMALL",type:"string",required:!1,description:"Spec 3.4. WIDTH override at viewport widths up to 760px."},{name:"HEIGHTSMALL",type:"string",required:!1,description:"Spec 3.4. HEIGHT override at viewport widths up to 760px."},{name:"ASPECT",type:"string",required:!1,description:'Spec 3.4. Width/height ratio for the cover crop, e.g. "4/4.4": the image fills its width and the height follows the ratio (CSS aspect-ratio). Overrides HEIGHT.'},{name:"ASPECTMID",type:"string",required:!1,description:"Spec 3.4. ASPECT applied at viewport widths up to 1024px."},{name:"ASPECTSMALL",type:"string",required:!1,description:"Spec 3.4. ASPECT applied at viewport widths up to 760px."},{name:"BORDER",type:"string",required:!1,description:'Spec 3.4. Border drawn around the image, e.g. "1px solid rgba(255,255,255,0.18)".'},{name:"SHADOW",type:"string",required:!1,description:'Spec 3.4. Box shadow under the image, e.g. "0 18px 50px rgba(0,0,0,0.45)" or a preset ("card"/"soft").'},{name:"CLASS",type:"string",required:!1,description:`Spec 3.4. Apply style classes from STYLES: CLASS "card featured" (later classes win; this element's own props win over all classes). Unknown class is KL3043.`},{name:"HIDE",type:"string",required:!1,description:'Spec 3.4. Hide at a breakpoint: "small" | "mid".'}],example:`IMAGE
    SOURCE "/images/hero.jpg"
    ALT "Hero image"
    RADIUS "12px"
END`,description:"Image block. SOURCE is required (KL3002). Caption pattern: follow the IMAGE with a TEXT line."},{name:"SLIDE",kind:"propBlock",props:[{name:"SOURCE",type:"string",required:!0,description:"Slide image URL or path (http:, https: or relative)."},{name:"ALT",type:"string",required:!1,description:"Alternative text for accessibility (KL3014 when missing)."},{name:"CAPTION",type:"string",required:!1,description:'Caption under the slide image. Text before " \u2014 " renders bold as the slide title. For structured captions use NAME/RESULT/DATE/TAG instead (spec 3.4).'},{name:"NAME",type:"string",required:!1,description:"Spec 3.4. Structured caption name line (display font, uppercase)."},{name:"RESULT",type:"string",required:!1,description:"Spec 3.4. Structured caption result line under NAME."},{name:"DATE",type:"string",required:!1,description:"Spec 3.4. Structured caption date text (left of the meta row)."},{name:"TAG",type:"string",required:!1,description:"Spec 3.4. Structured caption tag pill text (right of the meta row)."},{name:"CLASS",type:"string",required:!1,description:`Spec 3.4. Apply style classes from STYLES: CLASS "card featured" (later classes win; this element's own props win over all classes). Unknown class is KL3043.`},{name:"DISABLED",type:"string",required:!1,description:'Spec 3.4. "true" dims the link and makes it unclickable.'},{name:"FOCUSCOLOR",type:"string",required:!1,description:"Spec 3.4. Focus ring colour."},{name:"FOCUSRING",type:"string",required:!1,description:'Spec 3.7. "always" = ring on pointer focus too; default keyboard-only.'},{name:"HIDE",type:"string",required:!1,description:'Spec 3.4. Hide at a breakpoint: "small" | "mid".'}],example:`SLIDE
    SOURCE "/photos/pass.jpg"
    ALT "A learner who just passed"
    CAPTION "Jobin \u2014 Passed in Leighton Buzzard"
END`,description:"One carousel slide (spec 3.0). Only meaningful inside CAROUSEL (KL3025 elsewhere, where it renders as an image with its caption)."},{name:"LINK",kind:"propBlock",props:[{name:"TEXT",type:"string",required:!1,description:"Visible link text."},{name:"URL",type:"string",required:!0,description:"Link target: http:, https:, mailto:, tel: or a relative URL (KL3003 otherwise)."},{name:"ACTIVE",type:"boolean",required:!1,description:`TRUE marks the current page's link; inside SIDEBAR it renders highlighted. In HTML output it adds class="active" and aria-current="page".`},{name:"BACKGROUND",type:"string",required:!1,description:"Spec 3.0. With BACKGROUND the link renders as a pill button (call/WhatsApp CTAs) instead of underlined text."},{name:"COLOR",type:"string",required:!1,description:"Spec 3.0. Text colour for a pill link (default: the LINK style colour, or white on a BACKGROUND)."},{name:"RADIUS",type:"string",required:!1,description:'Spec 3.0. Pill corner radius, e.g. "999px" (default pill radius).'},{name:"BORDER",type:"string",required:!1,description:'Spec 3.0. Pill border, e.g. "1px solid rgba(255,255,255,0.2)" (ghost buttons).'},{name:"WIDTH",type:"string",required:!1,description:'Spec 3.0. "full" stretches a pill link to its column width; a size such as "220px" fixes its width.'},{name:"INLINE",type:"boolean",required:!1,description:"Spec 3.1. TRUE makes the link flow in a wrapping row with neighbouring INLINE or pill links (chip rows) instead of stacking one per line. Pill links (with BACKGROUND) flow automatically in runs of two or more."},{name:"SIZE",type:"string",required:!1,description:`Spec 3.4. Font size for this link/pill, e.g. "16px" (default: the base size). Plain links take the LINK rule's SIZE when set.`},{name:"WEIGHT",type:"string",required:!1,description:'Spec 3.4. Font weight for this link, e.g. "700".'},{name:"PADDING",type:"string",required:!1,description:'Spec 3.4. Pill padding, e.g. "14px 26px": the pill height is the text line-height plus the vertical padding and borders (CSS box model).'},{name:"ICON",type:"string",required:!1,description:"Spec 3.4. URL of a small icon drawn inside the pill before the text (e.g. a phone glyph)."},{name:"ICONSIZE",type:"string",required:!1,description:'Spec 3.4. ICON box size, e.g. "17px" (default "17px").'},{name:"ICONGAP",type:"string",required:!1,description:"Spec 3.4. Gap in px between the icon and the label (default 12.4px)."},{name:"FONT",type:"string",required:!1,description:'Spec 3.4. Font stack for this link, e.g. "\\"Arial Narrow\\", Arial, sans-serif".'},{name:"SIZESMALL",type:"string",required:!1,description:"Spec 3.4. Font size at viewports up to 760px wide."},{name:"LETTERSPACING",type:"string",required:!1,description:'Spec 3.4. Letter spacing in px or em, e.g. "0.03em".'},{name:"MARGINTOP",type:"string",required:!1,description:"Spec 3.4. Space before this link's line."},{name:"MINWIDTH",type:"string",required:!1,description:'Spec 3.4. Minimum pill width, e.g. "200px" (CSS min-width).'},{name:"SHADOW",type:"string",required:!1,description:'Spec 3.4. Pill box shadow, e.g. "0 10px 28px rgba(226,35,26,0.35)" or a preset.'},{name:"LINEHEIGHT",type:"string",required:!1,description:`Spec 3.4. Line-height multiplier used for this link's height and row pitch, e.g. "1.6".`},{name:"MARGINBOTTOM",type:"string",required:!1,description:`Spec 3.4. Space after this link's line (row gap in link lists), e.g. "8px".`},{name:"CLASS",type:"string",required:!1,description:`Spec 3.4. Apply style classes from STYLES: CLASS "card featured" (later classes win; this element's own props win over all classes). Unknown class is KL3043.`},{name:"DISABLED",type:"string",required:!1,description:'Spec 3.4. "true" dims the button and makes it unclickable.'},{name:"FOCUSCOLOR",type:"string",required:!1,description:"Spec 3.4. Focus ring colour."},{name:"FOCUSRING",type:"string",required:!1,description:'Spec 3.7. "always" = ring on pointer focus too; default keyboard-only.'},{name:"HIDE",type:"string",required:!1,description:'Spec 3.4. Hide at a breakpoint: "small" | "mid".'}],example:`LINK
    TEXT "About"
    URL "/about"
END`,description:"Hyperlink block. URL is required (KL3002). ACTIVE TRUE highlights the link (sidebar current chapter). BACKGROUND turns it into a pill CTA link (spec 3.0)."},{name:"BUTTON",kind:"propBlock",props:[{name:"TEXT",type:"string",required:!1,description:'Button label. The inline form BUTTON "Label" sets this without a block.'},{name:"ACTION",type:"string",required:!1,values:[...An],description:"OPEN_CONTACT scrolls to the contact form; SUBMIT_FORM submits the enclosing form (KL3004 otherwise)."},{name:"ONCLICK",type:"string",required:!1,description:'Spec 3.7 safe interaction: "TOGGLE <id>" / "SHOW <id>" / "HIDE <id>" (element with that ID), "OPEN <id>" / "CLOSE <id>" (a MODAL), "COPY <text>" (copy text to the clipboard), "SHARE" (Web Share API, falls back to copying the page link). Also written ON CLICK TOGGLE "<id>". Unknown verbs are KL3048; unknown ids are KL3047. No arbitrary JavaScript ever runs.'},{name:"VARIANT",type:"string",required:!1,values:[...en],description:"primary (default, the BUTTON style colours), dark (dark #282A35 background, white text), outline (transparent with a coloured border and text) or pill (fully rounded) (KL3010 otherwise)."},{name:"BACKGROUND",type:"string",required:!1,description:"Spec 3.0. This button's background colour, overriding the BUTTON style (e.g. a red call button beside a green WhatsApp button)."},{name:"COLOR",type:"string",required:!1,description:"Spec 3.0. This button's text colour, overriding the BUTTON style."},{name:"WIDTH",type:"string",required:!1,description:'Spec 3.0. "full" stretches the button to its column width; a size such as "220px" fixes its width (KL3010 otherwise).'},{name:"INLINE",type:"boolean",required:!1,description:"Spec 3.1. TRUE makes the button flow in a wrapping row with neighbouring INLINE buttons/links instead of taking its own line."},{name:"SIZE",type:"string",required:!1,description:'Spec 3.4. Button font size, e.g. "16px" (default: the base size).'},{name:"PADDING",type:"string",required:!1,description:'Spec 3.4. Button padding, e.g. "14px 26px": the height is the text line-height plus the vertical padding and borders (CSS box model).'},{name:"ICON",type:"string",required:!1,description:"Spec 3.4. URL of a small icon drawn inside the button before the text."},{name:"ICONSIZE",type:"string",required:!1,description:'Spec 3.4. ICON box size, e.g. "17px" (default "17px").'},{name:"ICONGAP",type:"string",required:!1,description:"Spec 3.4. Gap in px between the icon and the label (default 12.4px)."},{name:"FONT",type:"string",required:!1,description:"Spec 3.4. Font stack for this button."},{name:"WEIGHT",type:"string",required:!1,description:'Spec 3.4. Font weight for this button, e.g. "800".'},{name:"SIZESMALL",type:"string",required:!1,description:"Spec 3.4. Font size at viewports up to 760px wide."},{name:"MARGINTOP",type:"string",required:!1,description:"Spec 3.4. Space before the button."},{name:"LINEHEIGHT",type:"string",required:!1,description:`Spec 3.4. Line-height multiplier for the button label height (default 1.6). HTML <button> elements use a normal line-height (~1.15) in browsers; set \\"1.15\\" with MINHEIGHT to reproduce a native submit button's height.`},{name:"MINHEIGHT",type:"string",required:!1,description:'Spec 3.4. Minimum button height, e.g. \\"52px\\" (CSS min-height).'},{name:"MARGINBOTTOM",type:"string",required:!1,description:"Spec 3.4. Space after the button."},{name:"DISABLED",type:"string",required:!1,description:'Spec 3.4. "true" dims the button and makes it unclickable.'},{name:"FOCUSCOLOR",type:"string",required:!1,description:"Spec 3.4. Focus ring colour."},{name:"FOCUSRING",type:"string",required:!1,description:'Spec 3.7. "always" = ring on pointer focus too; default keyboard-only.'},{name:"MINWIDTH",type:"string",required:!1,description:'Spec 3.4. Minimum button width, e.g. "200px".'},{name:"SHADOW",type:"string",required:!1,description:'Spec 3.4. Button box shadow, e.g. "0 10px 28px rgba(226,35,26,0.35)" or a preset.'},{name:"RADIUS",type:"string",required:!1,description:'Spec 3.4. Button corner radius override, e.g. "999px".'},{name:"BORDER",type:"string",required:!1,description:'Spec 3.4. Button border, e.g. "2px solid rgba(255,255,255,0.14)" (counts into the box height like CSS).'},{name:"CLASS",type:"string",required:!1,description:`Spec 3.4. Apply style classes from STYLES: CLASS "card featured" (later classes win; this element's own props win over all classes). Unknown class is KL3043.`},{name:"HIDE",type:"string",required:!1,description:'Spec 3.4. Hide at a breakpoint: "small" | "mid".'}],example:`BUTTON
    TEXT "Get Started"
    ACTION "OPEN_CONTACT"
END`,description:'Button block, or inline: BUTTON "Label" on one line. VARIANT "dark" renders the dark secondary style; "outline" and "pill" are the spec-3.0 variants.'},{name:"INPUT",kind:"propBlock",props:[{name:"TYPE",type:"string",required:!0,values:[...Cn],description:"Field type (KL3008 otherwise)."},{name:"NAME",type:"string",required:!0,description:"Field name; also derives the element ID, so names must be unique per page (KL3013)."},{name:"PLACEHOLDER",type:"string",required:!1,description:"Placeholder text shown in the empty field."},{name:"REQUIRED",type:"boolean",required:!1,description:"TRUE makes the field required."},{name:"OPTIONS",type:"string",required:!1,description:'Spec 3.4. For TYPE "SELECT": choices separated by "|", e.g. "Luton|Dunstable|Other". The PLACEHOLDER is the empty prompt.'},{name:"FULL",type:"string",required:!1,description:'Spec 3.4. "true" spans both columns of a 2-column FORM grid.'},{name:"HEIGHT",type:"string",required:!1,description:'Spec 3.4. Field box height, e.g. "52px" (TEXTAREA default "130px").'},{name:"PADDING",type:"string",required:!1,description:'Spec 3.4. Field inner padding, e.g. "13px 15px".'},{name:"RADIUS",type:"string",required:!1,description:'Spec 3.4. Field corner radius, e.g. "12px".'},{name:"BACKGROUND",type:"string",required:!1,description:'Spec 3.4. Field background colour, e.g. "#010a1e".'},{name:"BORDER",type:"string",required:!1,description:'Spec 3.4. Field border, e.g. "1px solid rgba(255,255,255,0.22)".'},{name:"SIZE",type:"string",required:!1,description:'Spec 3.4. Field text size, e.g. "16px".'},{name:"LABELSIZE",type:"string",required:!1,description:'Spec 3.4. Field label size, e.g. "14.72px" (labels are weight 800).'},{name:"CLASS",type:"string",required:!1,description:`Spec 3.4. Apply style classes from STYLES: CLASS "card featured" (later classes win; this element's own props win over all classes). Unknown class is KL3043.`},{name:"DISABLED",type:"string",required:!1,description:'Spec 3.4. "true" dims the field and makes it uneditable.'},{name:"SEND",type:"string",required:!1,description:`Spec 3.10. Comma-separated DESTINATION names this field is sent to, e.g. SEND "crm,email". Required on every INPUT once the FORM declares DESTINATIONs: a field with no SEND is KL3089 and a SEND naming an undeclared destination is KL3090. The field's value is POSTed only to its SEND destinations.`},{name:"SHOWIF",type:"string",required:!1,description:'Spec 3.7. Show this field only while another field matches: SHOWIF "Experience EQUALS Yes" (EQUALS, NOTEQUALS, EMPTY, NOTEMPTY). While hidden the field is disabled and never submits. The watched field must exist in the same FORM (KL3047).'},{name:"FOCUSCOLOR",type:"string",required:!1,description:"Spec 3.4. Focus ring colour."},{name:"FOCUSRING",type:"string",required:!1,description:'Spec 3.7. "always" = ring on pointer focus too; default keyboard-only.'},{name:"HIDE",type:"string",required:!1,description:'Spec 3.4. Hide at a breakpoint: "small" | "mid".'}],example:`INPUT
    TYPE "EMAIL"
    NAME "Email"
    REQUIRED TRUE
END`,description:"Form field. TYPE and NAME are required (KL3002). Only submits inside FORM (KL3011 elsewhere)."},{name:"VIDEO",kind:"propBlock",props:[{name:"SOURCE",type:"string",required:!0,description:"Video URL or path (http:, https: or relative)."},{name:"WIDTH",type:"string",required:!1,description:'Display width, e.g. "640px".'},{name:"HEIGHT",type:"string",required:!1,description:'Display height, e.g. "360px".'}],example:`VIDEO
    SOURCE "/videos/intro.mp4"
END`,description:"Video block. SOURCE is required (KL3002)."},{name:"FORM",kind:"form",props:Dn,children:[...wt],example:`FORM "Contact Form"
    ACTION "web3forms"
    SUBJECT "Website enquiry"
    INPUT
        TYPE "TEXT"
        NAME "Full Name"
    END
    BUTTON
        TEXT "Send"
        ACTION "SUBMIT_FORM"
    END
END`,description:'Form container with an optional quoted title. INPUT children submit with the form; BUTTON ACTION "SUBMIT_FORM" submits it. Leading prop lines (spec 3.5) configure delivery: ACTION "web3forms" or an https endpoint makes the generated page POST the fields as JSON (honeypot included, success shown only on a confirmed 2xx response); without ACTION the form does not deliver and warns KL3041. Instance style props (COLUMNS/GAP) may also lead the block.'},{name:"INCLUDE",kind:"leaf",props:[],example:'INCLUDE "partials/header.kelik"',description:"Compile-time inclusion (spec 3.5): splices the body commands of a partial file in place. Partials hold bare body commands (no PAGE wrapper) and may INCLUDE further partials; cycles and missing files are KL3038. Diagnostics inside a partial name the partial file. Paths resolve relative to the including file (project builds and CLI compiles provide the resolver)."},{name:"LAYOUT",kind:"block",props:[],children:["HEAD","STYLE","BODY"],example:'LAYOUT "main"',description:`Shared page shell (spec 3.5). In a page, the line LAYOUT "main" applies the named layout file: its HEAD theme and STYLE merge under the page's own (page wins), and its BODY wraps the page BODY at the SLOT. Layout files live in kelik.json "layouts" or layouts/<name>.kelik and contain one LAYOUT block with HEAD/STYLE/BODY. Layout nav links for the current page are marked ACTIVE automatically. Unknown layouts, missing/duplicate SLOTs and nested layouts are KL3039.`},{name:"SLOT",kind:"leaf",props:[],example:'SLOT "content"',description:"Content slot inside a LAYOUT file's BODY (spec 3.5): replaced by the page's BODY children during layout merge. Exactly one per layout; a SLOT surviving into a page is KL3039."},{name:"PAGES",kind:"leaf",props:[],example:"PAGES",description:`Generated navigation (spec 3.5): expands to one LINK per entry of the kelik.json "pages" list, with the current page's link marked ACTIVE. Typically placed inside a layout NAV. Without a project page list it warns KL3039 and renders nothing.`},{name:"TABS",kind:"container",props:[{name:"ID",type:"string",required:!1,description:"Widget id (auto-assigned k-tabs-N when absent)."},{name:"ACTIVE",type:"string",required:!1,description:"Spec 3.7. 1-based initially selected tab (default 1; KL3048 out of range)."},{name:"CLASS",type:"string",required:!1,description:"Spec 3.4. Apply style classes from STYLES."}],children:["TAB"],example:`TABS
    TAB "Manual"
        P "Manual lessons in a dual-control Golf."
    END
    TAB "Automatic"
        P "Automatic lessons for a calmer start."
    END
END`,description:"Tabbed panels (spec 3.7): holds TAB blocks only (KL3048 otherwise). HTML renders the WAI-ARIA tabs pattern (arrow-key navigation, aria-selected); canvas draws a tab bar with keyboard-focusable tabs. Every panel's content is in the mirror."},{name:"TAB",kind:"container",props:[],children:[...wt],example:`TAB "Manual"
    P "Manual lessons."
END`,description:'One tab panel (spec 3.7): TAB "Label" plus panel content. Only inside TABS (KL3048 elsewhere).'},{name:"PLAYGROUND",kind:"container",props:[{name:"COMPILER",type:"string",required:!1,description:`Spec 3.9. URL of the in-browser Kelik compiler bundle (relative same-origin path such as "kelik-compiler.js", or https). The HTML target loads it and compiles the visitor's edits live; outputs are real compiler output. KL3076 when missing or not a valid URL.`},{name:"HEIGHT",type:"string",required:!1,description:'Spec 3.9. Preview height, e.g. "420px" (default 420px; KL3076 when malformed).'},{name:"ID",type:"string",required:!1,description:"Widget id (auto-assigned k-pg-N when absent)."},{name:"CLASS",type:"string",required:!1,description:"Spec 3.4. Apply style classes from STYLES."}],children:["PRESET"],example:`PLAYGROUND
    COMPILER "kelik-compiler.js"
    PRESET "Hello page"
        CODE "PAGE \\"Hello\\"\\nBODY\\n    H1 \\"Hello\\"\\nEND BODY\\nEND PAGE"
    END
END`,description:"Live Kelik playground (spec 3.9): holds PRESET blocks only (KL3076 otherwise). HTML emits an editor with preset buttons, a live preview iframe, diagnostics and the real output size/proof summary, wired to the COMPILER bundle. Spec 3.10 adds share links: the Copy share link button encodes the editor source into the URL hash (deflate + base64url), and opening such a link loads that source into the editor; an invalid hash loads the default preset. Canvas renders the presets as code samples with a note; the mirror carries the same text. Without JavaScript the presets remain readable as code."},{name:"PRESET",kind:"container",props:[],children:["CODE"],example:`PRESET "Hello page"
    CODE "PAGE \\"Hello\\"\\nBODY\\n    H1 \\"Hello\\"\\nEND BODY\\nEND PAGE"
END`,description:'One playground preset (spec 3.9): PRESET "Label" plus one CODE block holding Kelik source. Only inside PLAYGROUND (KL3076 elsewhere).'},{name:"ACCORDION",kind:"container",props:[{name:"ID",type:"string",required:!1,description:"Widget id (auto-assigned k-acc-N when absent)."},{name:"MULTI",type:"boolean",required:!1,description:"Spec 3.7. TRUE allows several items open at once (default: opening one closes the others)."},{name:"OPEN",type:"string",required:!1,description:"Spec 3.7. 1-based initially open item (default: all closed; KL3048 out of range)."},{name:"CLASS",type:"string",required:!1,description:"Spec 3.4. Apply style classes from STYLES."}],children:["ITEM"],example:`ACCORDION
    ITEM "How much are lessons?"
        P "From \xA338 per hour."
    END
    ITEM "Which areas do you cover?"
        P "Luton, Dunstable and Leighton Buzzard."
    END
END`,description:"Collapsible sections (spec 3.7): holds ITEM blocks only (KL3048 otherwise). Each item header is a real button with aria-expanded in HTML; canvas headers are keyboard-focusable hit regions. All item content is in the mirror."},{name:"MODAL",kind:"container",props:[{name:"TITLE",type:"string",required:!1,description:"Spec 3.7. Dialog heading and accessible name (default: the modal id)."},{name:"CLOSE",type:"string",required:!1,description:'Spec 3.7. Close button text (default "Close").'},{name:"CLASS",type:"string",required:!1,description:"Spec 3.4. Apply style classes from STYLES."}],children:[...wt],example:`MODAL "book"
    TITLE "Book a lesson"
    P "Call 07729 820644 or send the form."
END`,description:'Modal dialog (spec 3.7): MODAL "id" plus content; a BUTTON opens it with ONCLICK "OPEN <id>" (KL3047 for unknown ids, KL3049 when nothing opens it). HTML uses the native <dialog> (Esc and backdrop close, focus returns to the opener); canvas draws a dimmed overlay card with trapped focus. Content is in the mirror.'},{name:"COUNTDOWN",kind:"propBlock",props:[{name:"LABEL",type:"string",required:!1,description:'Spec 3.7. Text before the timer, e.g. "Offer ends in".'},{name:"DONE",type:"string",required:!1,description:'Spec 3.7. Text shown after the target passes (default "Countdown finished").'}],example:`COUNTDOWN "2027-01-01T09:00"
    LABEL "New year offer ends in"
    DONE "Offer ended"
END`,description:"Live countdown (spec 3.7) to an ISO date or datetime (KL3048 when malformed). Updates every second; without JavaScript it shows the target date. Naive datetimes use the visitor's local time."},{name:"OPENHOURS",kind:"propBlock",props:[{name:"HOURS",type:"string",required:!0,description:'Spec 3.7. Opening hours: "Mo-Fr 09:00-17:00; Sa 10:00-14:00; Su closed". Days Mo/Tu/We/Th/Fr/Sa/Su, ranges and comma lists; a close before its open runs past midnight. KL3048 when malformed.'},{name:"OPEN",type:"string",required:!1,description:'Spec 3.7. Badge text while open (default "Open now"); {closes} expands to the closing time.'},{name:"CLOSED",type:"string",required:!1,description:'Spec 3.7. Badge text while closed (default "Closed"); {next} expands to the next opening, {hours} to the HOURS text.'}],example:`OPENHOURS
    HOURS "Mo-Fr 09:00-17:00; Sa 10:00-14:00; Su closed"
    OPEN "Open now \u2014 call us"
    CLOSED "Closed \u2014 opens {next}"
END`,description:"Live open/closed badge (spec 3.7) computed from HOURS in the visitor's local time, refreshed every minute. Without JavaScript it shows the opening hours text."},{name:"EFFECT",kind:"leaf",props:[{name:"COUNT",type:"string",required:!1,description:'Spec 3.11. PARTICLES only: particle count, a whole number such as "90" (default 90). The particle budget caps one effect at 160 and the page at 320; exceeding either is KL3102 unless RELAXED records a reason (KL3103). Counts auto-scale down on narrow screens at runtime.'},{name:"COLOR",type:"string",required:!1,description:`Spec 3.11. PARTICLES only: particle colour, e.g. "#FFFFFF" (default "#6E9BFF"). Particles draw at capped alpha behind the content, so the section's contrast proof is unchanged. Invalid colours are KL3101.`},{name:"SPEED",type:"string",required:!1,values:["slow","normal","fast"],description:'Spec 3.11. PARTICLES only: drift speed \u2014 "slow", "normal" (default) or "fast". Anything else is KL3101.'},{name:"LINKED",type:"boolean",required:!1,description:"Spec 3.11. PARTICLES only: TRUE (or bare LINKED) draws faint lines between nearby particles. Default FALSE."},{name:"RELAXED",type:"string",required:!1,description:'Spec 3.11. PARTICLES only: RELAXED "reason" downgrades a particle-budget exceedance (KL3102) to warning KL3103 and records the reason in the proof record. RELAXED without a reason is KL3104.'},{name:"STAGGER",type:"string",required:!1,description:'Spec 3.11. REVEAL only: per-child reveal delay in milliseconds, "0" to "2000" (default "90"). Children reveal in order as the container scrolls into view.'},{name:"DEPTH",type:"string",required:!1,description:`Spec 3.11. PARALLAX only: lag strength from "0" (none) to "1" (strongest), e.g. "0.3" (default). Applies to the container's decorative layer (background image, gradient or particles).`},{name:"FROM",type:"string",required:!1,description:`Spec 3.11. GRADIENT only: first gradient stop colour (default "#E8F0FE"). Both stops must keep the container's text at WCAG AA contrast (KL3108).`},{name:"TO",type:"string",required:!1,description:`Spec 3.11. GRADIENT only: second gradient stop colour (default "#F3E8FD"). Both stops must keep the container's text at WCAG AA contrast (KL3108).`},{name:"ANGLE",type:"string",required:!1,description:'Spec 3.11. GRADIENT only: gradient angle in degrees, "-360" to "360" (default "135", CSS linear-gradient convention).'}],example:`SECTION
    EFFECT PARTICLES COUNT "90" COLOR "#FFFFFF" SPEED "slow" LINKED
    EFFECT REVEAL STAGGER "120"
    H1 "Welcome"
END`,description:'Declarative visual effect (spec 3.11) decorating its parent SECTION, HEADER, FOOTER or DIV (KL3105 elsewhere). EFFECT PARTICLES draws drifting dots (optionally LINKED) on a decorative canvas behind the content; EFFECT REVEAL fades/rises the container\'s children in with a STAGGER as they scroll into view; EFFECT PARALLAX lags the decorative layer (background image, gradient or particles) by DEPTH; EFFECT GRADIENT animates a two-stop gradient behind the content. One EFFECT line per kind per container (KL3106). Effects are decorative by contract: pointer-events none, aria-hidden, transform/opacity only (zero layout shift), the effects runtime ships only when effects are used, and every effect is disabled under prefers-reduced-motion with content fully visible (no-JS visitors always see everything). Unknown kinds/options are KL3100, invalid values KL3101, particle-budget exceedances KL3102 (RELAXED "reason" downgrades to KL3103, recorded in the proof), effects with nothing to act on warn KL3107, and gradient stops that would drop text below AA contrast are KL3108. The proof record lists the effects and particle budget; `kelik verify` recomputes them from the document markers.'},{name:"FONT",kind:"block",props:[{name:"SOURCE",type:"string",required:!0,description:'Spec 3.7. Local font file (woff2/woff/ttf/otf, self-hosted with font-display: swap and preload) or "google:Family:400,700" for Google Fonts (opt-in; Google sees visitor IPs \u2014 see SPEC \xA77.9). KL3055 when invalid.'},{name:"WEIGHT",type:"string",required:!1,description:'Spec 3.7. Font weight 100-900 or "variable" (default 400).'},{name:"STYLE",type:"string",required:!1,values:["normal","italic"],description:'Spec 3.7. Font style (default "normal").'},{name:"DISPLAY",type:"string",required:!1,values:["swap","block","fallback","optional"],description:'Spec 3.7. font-display strategy (default "swap").'}],example:`FONT "Inter"
    SOURCE "fonts/inter.woff2"
    WEIGHT "400"
END`,description:'Font declaration (spec 3.7): a page-level block (direct child of PAGE or LAYOUT). Declaring a font makes it available to STYLE FONT "Inter". Canvas waits for declared fonts before first paint (800ms cap) so text never flashes in a fallback face.'},{name:"BUSINESS",kind:"block",props:Pn,example:`BUSINESS
    NAME "WH Driving School"
    TYPE "DrivingSchool"
    PHONE "+447729820644"
    AREA "Luton, Dunstable"
END`,description:"Business identity (spec 3.5): a page-level block emitted as schema.org LocalBusiness JSON-LD in both targets and recorded as a proof claim. NAME is required; TYPE must be a known schema.org business type (KL3042)."},{name:"ACCOUNT",kind:"block",props:[{name:"LOGIN",type:"string",required:!0,values:[...mr],description:'Login provider for Kelik Data pages. "github" (spec 3.3): the visitor signs in with a GitHub token entered at runtime \u2014 tokens are never written in source (KL3030) and never embedded in output. "supabase" (spec 3.7): Supabase email/password or magic-link sign-in; roles (owner/staff/kitchen) come from the profiles table and row-level security decides who may read or write. "api" (spec 3.8): sign-in against the generated MySQL/PostgreSQL API (email + password; the API issues a signed token and enforces roles/permits server-side). LOGIN must match a DATA backend on the page (KL3057).'}],example:`ACCOUNT
    LOGIN "github"
END`,description:'Kelik Data login (spec 3.3). A page-level block (direct child of PAGE) declaring how data panels on this page sign in: LOGIN "github" for GitHub-backend tables (token + password at runtime; the token is stored only in the browser, encrypted) or LOGIN "supabase" for Supabase-backend tables (email/password or magic link; roles enforced by row-level security). LOGIN is required (KL3035) and must match a DATA backend on the page (KL3057). Writes (DATATABLE EDITABLE TRUE, DATAFORM SUBMIT "direct") require a matching ACCOUNT (KL3034); moderated public submissions (SUBMIT "pr"/"queue") do not.'},{name:"DATA",kind:"block",props:[{name:"GITHUB",type:"string",required:!1,description:'GitHub backend (default): repository holding the table, as "owner/repo" (KL3032 otherwise). May be written on the DATA line (DATA "orders" GITHUB "owner/repo") or as a GITHUB prop line inside the block.'},{name:"SUPABASE",type:"string",required:!1,description:'Supabase backend (spec 3.7): project URL, e.g. "https://your-ref.supabase.co". May be written on the DATA line (DATA "orders" SUPABASE "https://...") or as a SUPABASE prop line; a kelik.json "supabase" entry can supply it instead. Invalid or missing connection is KL3057.'},{name:"MYSQL",type:"string",required:!1,description:`MySQL backend (spec 3.8): base URL of the generated API, e.g. "https://api.example.com". May be written on the DATA line (DATA "orders" MYSQL "https://...") or as a MYSQL prop line; a kelik.json "sql" entry can supply it instead. The browser only talks to the API \u2014 database credentials live only in the API's environment. Invalid or missing API URL is KL3073.`},{name:"POSTGRES",type:"string",required:!1,description:'PostgreSQL backend (spec 3.8): base URL of the generated API, e.g. "https://api.example.com". May be written on the DATA line (DATA "orders" POSTGRES "https://...") or as a POSTGRES prop line; a kelik.json "sql" entry can supply it instead. Invalid or missing API URL is KL3073.'},{name:"ANONKEY",type:"string",required:!1,description:"Supabase anon (public) key. Safe to publish \u2014 row-level security is the security boundary. Required for Supabase tables (KL3057); a service_role/secret key here is a hard error (KL3030)."},{name:"PUBLIC",type:"boolean",required:!1,description:"Supabase backend: TRUE allows anonymous reads (RLS public-select policy), e.g. a public menu. A table with PRIVATE fields may not be PUBLIC (KL3058)."},{name:"REPO",type:"string",required:!1,values:[...On],description:'Repository visibility: "private" (default) or "public". A table with PRIVATE fields in a public repository fails compilation (KL3033) \u2014 private client data never goes to a public repo, not even encrypted. A kelik.json "data" entry written by kelik db create records the real visibility and overrides this declaration.'},{name:"SUBMIT",type:"string",required:!1,values:[...Qt],description:'Default write mode for forms bound to this table: "direct" (signed-in writes land immediately), "pr" (GitHub backend: submissions open a branch + Pull Request for the owner to merge; signed-out visitors get a prefilled GitHub issue link) or "queue" (Supabase backend: submissions insert as status=pending for the owner to approve). "pr" on Supabase / "queue" on GitHub is KL3036. Default "direct".'},{name:"SEALKEY",type:"string",required:!1,description:"Pin the owner's seal public key (base64, 32 bytes; kelik db sealkey prints it). The runtime refuses to seal PRIVATE submissions when schema.json publishes a different key, so a swapped key cannot redirect submissions (KL3056 for a malformed pin). Optional but recommended for PR-mode tables."},{name:"ROLES",type:"string",required:!1,description:'Spec 3.8, Supabase backend: comma-separated role names for this project, e.g. ROLES "owner,staff,kitchen,customer". Generated SQL constrains profiles.role to the union of declared roles (default owner/staff/kitchen). PERMIT actors must be declared roles or public/authenticated/owner-row (KL3064).'},{name:"PERMIT",type:"string",required:!1,description:`Spec 3.8, Supabase backend: one access rule per line \u2014 PERMIT "READ staff,owner", PERMIT "WRITE owner-row,staff", PERMIT "DELETE owner". Actors: public (anyone), authenticated (any signed-in user), owner-row (the row's OWNER field equals the signed-in user), or a role name from ROLES. Compiled to row-level-security policies. Operations without a PERMIT keep the defaults: staff read/write, owner delete, public read only with PUBLIC TRUE, plus owner-row read/write when the table has an OWNER field. PERMIT READ public on a table with PRIVATE fields is KL3058.`}],children:["FIELD","RECORD"],example:`DATA "orders" GITHUB "owner/repo"
    FIELD "name" TEXT PRIVATE
    FIELD "phone" TEL PRIVATE
    FIELD "sofa" TEXT
END`,description:"A Kelik Data table (spec 3.3 GitHub backend; spec 3.7 Supabase backend; spec 3.8 MySQL/PostgreSQL backends). Page-level block (direct child of PAGE). The DATA language is identical on every backend \u2014 the author switches one word. GitHub: the table lives in the named repository as data/<table>.json with its schema in schema.json; reads and writes go through the GitHub Contents API with SHA-checked commits and bounded conflict retry; PRIVATE fields are AES-GCM-encrypted in the browser before anything is sent. Supabase: the table is a Postgres table created by `kelik db create --backend supabase` (generated SQL: RLS policies, moderation status column, realtime, RPCs); PRIVATE fields are restricted by row-level security and ENCRYPTED fields are additionally AES-GCM-encrypted client-side. MySQL/PostgreSQL: the table lives in the owner's own database behind a generated serverless API (`kelik db create --backend mysql|postgres` writes the SQL schema plus a deployable Cloudflare Worker / Vercel function API with parameterized queries, token auth and PERMIT enforcement; credentials live only in the API's environment). Choose GitHub for free, small, tens-of-writes-a-day data; Supabase for managed realtime/transactions/roles/payments; MySQL/PostgreSQL when the data must live in a database the owner already runs."},{name:"FIELD",kind:"leaf",props:[],example:'FIELD "phone" TEL PRIVATE',description:`One column of a DATA table (spec 3.3). Form: FIELD "name" TYPE ["options"|"target"] [PRIVATE] [ENCRYPTED] [PERUSER] [REQUIRED] [ONDELETE CASCADE]. TYPE is one of TEXT, EMAIL, PASSWORD, NUMBER, TEL, DATE, MONEY, BOOL, CHOICE, ENUM, URL, IMAGE, RELATION, OWNER (KL3031 otherwise); CHOICE and ENUM (spec 3.10, stored as CHOICE) carry comma-separated options: FIELD "size" CHOICE "S,M,L"; URL holds an http/https/mailto/tel or relative link and IMAGE an image URL/path (both type-checked in RECORD seeds, KL3077); RELATION carries its target table: FIELD "customer_id" RELATION "customers" (spec 3.8 \u2014 a foreign key on Supabase, a stored record id resolved client-side on GitHub; ONDELETE RESTRICT (default) / CASCADE / SETNULL; forms render a picker of target records; unknown targets are KL3063). OWNER (spec 3.8, Supabase only) holds the signed-in user's id: forms never ask for it, generated RLS lets each user see/edit only their own rows unless PERMIT says otherwise. PERUSER (spec 3.8) with ENCRYPTED derives the AES-GCM key per signed-in user instead of one shared password key; it requires an OWNER field (KL3064). PRIVATE marks client data: on the GitHub backend values are AES-GCM-encrypted client-side before storage and the compiler refuses PRIVATE fields in public repositories (KL3033); on the Supabase backend PRIVATE fields are restricted by row-level security and forbid PUBLIC tables (KL3058), and ENCRYPTED adds client-side AES-GCM on top so the database holds only ciphertext. Names are lowercase slugs (KL3037 for invalid or reserved names: id, created, updated, plus created_at/updated_at/status on Supabase). FIELD only belongs inside DATA.`},{name:"RECORD",kind:"block",props:[],example:`RECORD
    "name" "Soup of the day"
    "price" "4.50"
    "available" TRUE
END RECORD`,description:'One compile-time seed record inside DATA (spec 3.10). Each line is "field" "value" (or "field" TRUE/FALSE for BOOL fields). Every value is type-checked against the table\'s FIELD declarations at compile time: a type mismatch is KL3077, a missing REQUIRED field KL3078, an undeclared field KL3079, an ENUM/CHOICE value outside the declared options KL3081, and a repeated field KL3082. PRIVATE/OWNER fields cannot be seeded (KL3077). `kelik db create` writes RECORDs as the table\'s initial records (ids seed-1, seed-2, \u2026); record values are never embedded in the compiled page. A DATA block with RECORDs but no FIELDs is an untyped collection: it compiles with warning KL3080 and its records are not type-checked.'},{name:"DATATABLE",kind:"propBlock",props:[{name:"TITLE",type:"string",required:!1,description:"Heading shown above the table. Default: the table name, capitalised."},{name:"EDITABLE",type:"boolean",required:!1,description:"TRUE shows Add / Edit / Delete controls to signed-in users (requires a matching ACCOUNT, KL3034). Default FALSE: read-only view (private repositories still need sign-in to read)."},{name:"LIVE",type:"boolean",required:!1,description:"Spec 3.7, Supabase backend: TRUE subscribes to realtime changes \u2014 new/changed rows appear without refresh (kitchen-display style). On the GitHub backend LIVE is KL3060."},{name:"ROWCALL",type:"string",required:!1,description:'Spec 3.7, Supabase backend: name of an ACTION to offer as a per-row button (e.g. ROWCALL "sell-item" sells one unit of that row via the transactional RPC). Unknown actions are KL3059; GitHub backend is KL3060.'},{name:"ROWCALLLABEL",type:"string",required:!1,description:"Label for the ROWCALL button. Default: the action name, capitalised."},{name:"FILTER",type:"string",required:!1,description:'Show only rows matching field=value, e.g. FILTER "status=pending" for a moderation queue. The field must be declared (or status). On Supabase the filter runs server-side and the field gets an index.'},{name:"JOIN",type:"string",required:!1,description:'Spec 3.8: display related fields through RELATION fields, e.g. JOIN "customers.name,customers.phone". Each entry is target.field where this table has a RELATION field to that target and the field exists there (KL3063 otherwise). Supabase embeds server-side (PostgREST); GitHub resolves client-side from loaded records.'},{name:"PAGE",type:"string",required:!1,description:'Spec 3.8: page size for server-side pagination, e.g. PAGE "50". Supabase fetches one page at a time (Range + count) with Previous/Next controls; GitHub paginates client-side over loaded records. Must be a positive whole number (KL3066).'},{name:"SEARCH",type:"string",required:!1,description:'Spec 3.8: comma-separated fields a search box matches (case-insensitive contains), e.g. SEARCH "name,item". Supabase searches server-side (ilike) and indexes the fields; GitHub searches loaded records client-side. Unknown fields are KL3066.'},{name:"SORT",type:"string",required:!1,description:'Spec 3.8: sort order "field asc" or "field desc" ("created" sorts by creation time). Supabase sorts server-side; GitHub sorts client-side. Unknown fields/directions are KL3066.'}],example:`DATATABLE "orders"
    TITLE "Orders"
    EDITABLE TRUE
END`,description:'A live table bound to a DATA table (spec 3.3): DATATABLE "orders" renders the records from the GitHub repository, decrypting PRIVATE fields after sign-in. Offline, it shows the last synced copy with an honest "offline" banner. The table name must match a DATA block (KL3034). Dynamic rows are never part of the static mirror or proof text \u2014 the mirror carries the heading, field labels and sign-in note only.'},{name:"DATAFORM",kind:"propBlock",props:[{name:"TITLE",type:"string",required:!1,description:'Form heading. Default: "Add to <table>".'},{name:"SUBMIT",type:"string",required:!1,values:[...Qt],description:`Write mode for this form: "direct" writes the record (requires a matching ACCOUNT, KL3034); "pr" (GitHub) opens a Pull Request for the owner to merge; "queue" (Supabase) inserts as status=pending for the owner to approve. Default: the table's SUBMIT.`},{name:"BUTTON",type:"string",required:!1,description:'Submit button label. Default "Send".'}],example:`DATAFORM "orders"
    TITLE "Ask about a sofa"
    SUBMIT "pr"
    BUTTON "Send enquiry"
END`,description:"An add-record form generated from a DATA table's FIELD definitions (spec 3.3). PRIVATE fields are encrypted in the browser before submission in every mode. The table name must match a DATA block (KL3034)."},{name:"DATASTATS",kind:"propBlock",props:[{name:"TITLE",type:"string",required:!1,description:"Heading shown above the statistics. Default: the table name, capitalised."},{name:"SUM",type:"string",required:!1,description:'Comma-separated NUMBER/MONEY fields to total, e.g. SUM "total". Unknown or non-numeric fields are KL3075.'},{name:"COUNT",type:"boolean",required:!1,description:"TRUE shows the record count. At least one of SUM/COUNT/RECENT is required (KL3075)."},{name:"RECENT",type:"boolean",required:!1,description:"TRUE shows the most recent record's date. At least one of SUM/COUNT/RECENT is required (KL3075)."}],example:`DATASTATS "orders"
    TITLE "Orders at a glance"
    COUNT TRUE
    SUM "total"
    RECENT TRUE
END`,description:"Live aggregate statistics for a DATA table (spec 3.8): record count, sums of NUMBER/MONEY fields and the latest record date \u2014 the building block of generated admin dashboards (`kelik admin`). Works on every backend: Supabase and the generated MySQL/PostgreSQL API aggregate server-side; the GitHub backend aggregates loaded records (PRIVATE sums stay locked until sign-in). The table name must match a DATA block (KL3034); dynamic values are never part of the static mirror or proof text."},{name:"COMPONENT",kind:"block",props:[],children:[...wt],example:`COMPONENT "PriceCard"
    PROP "title" TEXT REQUIRED
    PROP "price" TEXT "Ask for a quote"
    DIV
        H3 "{{title}}"
        P "{{price}}"
        SLOT "content"
    END DIV
END COMPONENT`,description:`A reusable, parameterised body template (spec 3.8). Page-level block (direct child of PAGE). PROP lines declare parameters (PROP "name" TYPE ["default"] [REQUIRED]); the remaining body commands form the template. {{name}} placeholders in leaf text and string prop values are substituted when the component is instantiated with USE; the single SLOT "content" is replaced by the USE block's children. Expansion happens at compile time (like INCLUDE), so both targets render identical output and diagnostics inside a template point at the template. Duplicate components are KL3070; prop problems KL3071; cycles/multiple SLOTs KL3072.`},{name:"USE",kind:"block",props:[],children:[...wt],example:`USE "PriceCard"
    title "Manual lessons"
    price "\xA338/hr"
    P "First lesson half price."
END USE`,description:'Instantiate a COMPONENT (spec 3.8): USE "PriceCard" followed by lowercase prop lines (title "\u2026") and optional slot children, closed by END USE. A bare USE "Name" line works when every prop has a default. Unknown components are KL3070 (with a did-you-mean fix); unknown/missing props are KL3071; providing slot children to a component without a SLOT is KL3072. Components may USE other components (depth 16, cycles refused).'},{name:"ACTION",kind:"block",props:[{name:"TABLE",type:"string",required:!0,description:"Supabase DATA table whose numeric field the action decrements atomically (KL3059 otherwise)."},{name:"DECREMENT",type:"string",required:!0,description:"NUMBER or MONEY field reduced by the BY quantity inside one transaction; the RPC refuses when stock is insufficient, so concurrent sells cannot oversell."},{name:"BY",type:"string",required:!1,description:'Quantity parameter name. Default "qty".'},{name:"INSERT",type:"string",required:!1,description:"Optional Supabase DATA table receiving a new row in the same transaction (e.g. the order record)."}],example:`ACTION "sell-item"
    TABLE "menu"
    DECREMENT "stock"
    BY "qty"
    INSERT "orders"
END`,description:"A transactional operation (spec 3.7, Supabase backend). Page-level block compiled to a Postgres RPC (kelik_<name>) by `kelik db create --backend supabase`: it decrements stock and inserts the order row atomically, raising an error when stock is insufficient. Invoke it with CALL or a DATATABLE ROWCALL button. ACTIONs on GitHub tables are KL3059 \u2014 transactions need Postgres."},{name:"CALL",kind:"propBlock",props:[{name:"QTY",type:"string",required:!1,description:"Quantity passed to the ACTION's BY parameter (positive whole number, KL3059 otherwise). Other props become RPC parameters by lowercased name."},{name:"ID",type:"string",required:!1,description:"Row id of the ACTION's TABLE to act on. DATATABLE ROWCALL supplies the row id automatically; standalone CALL buttons usually need ID."}],example:`CALL "sell-item" "Sell one"
    QTY 1
END`,description:'A button invoking an ACTION RPC (spec 3.7): CALL "sell-item" "Sell". The label defaults to the action name. Results (including "insufficient stock") are reported honestly beside the button. Unknown actions are KL3059.'},{name:"PAYMENT",kind:"block",props:[{name:"SUCCESS",type:"string",required:!1,description:"Page the customer returns to after paying (also set as the Payment Link's confirmation redirect in Stripe). The runtime marks the order paid when the return URL carries kelik_paid=<order-id>; a generated Supabase Edge Function snippet handles the Stripe webhook for server-verified confirmation."}],children:["LINK"],example:`PAYMENT "stripe"
    LINK "https://buy.stripe.com/test_..."
    LINK "20" "https://buy.stripe.com/test_..."
    SUCCESS "thanks.html"
END`,description:`Stripe Payment Links (spec 3.7). Page-level block: PAYMENT "stripe" with LINK lines \u2014 LINK "<url>" is the default link, LINK "<amount>" "<url>" maps an amount (major units) to its link for PAYBUTTON AMOUNT. Checkout happens entirely on Stripe's hosted page: card data never touches Kelik, and no secret key is ever needed in the page. Non-Stripe links are KL3061.`},{name:"PAYBUTTON",kind:"propBlock",props:[{name:"LINK",type:"string",required:!1,description:"A Stripe Payment Link for this button, overriding the PAYMENT block's links (KL3061 when not a Stripe link)."},{name:"AMOUNT",type:"string",required:!1,description:`FIELD name whose value on the visitor's latest record selects the matching PAYMENT LINK amount (e.g. AMOUNT "total"). Unknown fields are KL3061. Dynamic per-amount links beyond the declared map need the Stripe API \u2014 see SPEC \xA713.6.`},{name:"ORDER",type:"string",required:!1,description:"DATA table whose latest record id travels as client_reference_id, so the paid return (or webhook) can mark that record paid."},{name:"SUCCESS",type:"string",required:!1,description:"Return page after payment for this button (overrides PAYMENT SUCCESS)."}],example:`PAYBUTTON "Pay now"
    AMOUNT "total"
    ORDER "orders"
END`,description:'A Stripe Payment Link button (spec 3.7): PAYBUTTON "Pay now". Renders an anchor to the hosted Stripe checkout; on return with kelik_paid=<id> the runtime marks the order paid (Supabase) and shows confirmation. Without a PAYMENT block or LINK it is KL3061.'},{name:"FUNCTION",kind:"block",props:[{name:"TABLE",type:"string",required:!0,description:"Supabase DATA table the function works with: the generated Edge Function gets a typed row type and FIELD-derived input validation for it (KL3065 otherwise)."},{name:"AUTH",type:"string",required:!1,values:["required","none"],description:'"required" (default): the generated function rejects callers without a valid Supabase user token. "none": public endpoint (still validates input). Trigger-invoked functions receive the row payload from the database webhook.'}],example:`FUNCTION "send-confirmation"
    TABLE "orders"
    AUTH "required"
END`,description:"Backend business logic (spec 3.8, Supabase backend). Page-level block compiled by `kelik db create --backend supabase` to a Supabase Edge Function scaffold (supabase/functions/kelik-<name>/index.ts): typed table access, auth check, and input validation generated from the table's FIELD definitions; the handler body is clearly marked for the owner to complete (Kelik generates and validates the shell \u2014 it does not invent business logic). Deploy with `supabase functions deploy kelik-<name>`. Invoke from ON triggers or SCHEDULE jobs. FUNCTIONs on GitHub-only pages are KL3065."},{name:"ON",kind:"leaf",props:[],example:'ON INSERT "orders" CALL "send-confirmation"',description:'Database trigger (spec 3.8): ON INSERT "orders" CALL "send-confirmation" \u2014 after a row event (INSERT, UPDATE or DELETE) on the named Supabase table, invoke the named FUNCTION. Generated SQL installs a Postgres trigger that posts the row to the Edge Function via pg_net (enable the pg_net extension; the function must be deployed). Unknown tables/functions are KL3065.'},{name:"SCHEDULE",kind:"block",props:[{name:"CRON",type:"string",required:!0,description:'Five-field cron expression, e.g. "0 8 * * *" for daily 08:00 UTC. Invalid expressions are KL3065.'},{name:"CALL",type:"string",required:!1,description:"FUNCTION to invoke on the schedule. Default: the schedule's own name."}],example:`SCHEDULE "daily-report"
    CRON "0 8 * * *"
    CALL "daily-report"
END`,description:"Scheduled job (spec 3.8): compiled to a pg_cron job that invokes the named FUNCTION on the cron expression (enable the pg_cron extension; generated SQL includes the enable step). Unknown functions are KL3065."},{name:"API",kind:"leaf",props:[],example:'API "menu" PUBLIC',description:'Documented REST surface (spec 3.8): API "menu" PUBLIC publishes a read-only PostgREST view of the table (PRIVATE and ENCRYPTED fields excluded by column) that anyone may read; API "orders" AUTHENTICATED documents the table endpoint under row-level security. `kelik db create --backend supabase` writes API.md with endpoints and curl examples. GitHub-backend tables and unknown tables are KL3066.'}],wi=[{code:"KL1001",meaning:"Unterminated string: missing closing quote before end of line."},{code:"KL1002",meaning:"Unexpected character (including digit-led runs such as 16px, which must be quoted strings)."},{code:"KL1003",meaning:"Invalid escape sequence in a string; the character is treated literally."},{code:"KL2001",meaning:"Expected token: a required token or end of line was not found."},{code:"KL2002",meaning:"Unclosed block: end of input reached inside an open block."},{code:"KL2003",meaning:"Unexpected END: an END with no matching open block."},{code:"KL2004",meaning:"Missing string: a leaf command (H1, P, ...) reached end of line without its quoted string."},{code:"KL2005",meaning:"END name mismatch: END <NAME> does not match the innermost open block."},{code:"KL2006",meaning:"Content outside PAGE: a file must contain exactly one PAGE block."},{code:"KL2007",meaning:"Duplicate PAGE block: a program may contain only one PAGE."},{code:"KL3001",meaning:"Unknown command or style selector in this position."},{code:"KL3002",meaning:"Missing required property (e.g. IMAGE without SOURCE)."},{code:"KL3003",meaning:"Invalid URL: scheme not in the allowlist (http:, https:, mailto:, tel:, relative), or empty URL."},{code:"KL3004",meaning:"Invalid ACTION: only OPEN_CONTACT and SUBMIT_FORM are allowed; SUBMIT_FORM must be inside a FORM (error); OPEN_CONTACT without a FORM falls back to an email link (warning)."},{code:"KL3005",meaning:"Duplicate block: a second HEAD, STYLE, BODY or SCRIPT in one page (the first wins)."},{code:"KL3006",meaning:"Unknown property for the enclosing block; the property is ignored (warning)."},{code:"KL3007",meaning:"Duplicate property; the first occurrence wins (warning)."},{code:"KL3008",meaning:"Invalid INPUT TYPE: allowed types are TEXT, EMAIL, PASSWORD, NUMBER, TEL and DATE."},{code:"KL3009",meaning:"Missing TITLE in HEAD (warning)."},{code:"KL3010",meaning:"ITEM outside LIST (warning); also invalid plugin property value kind or value outside its allowlist (error)."},{code:"KL3011",meaning:"INPUT outside FORM: inputs only submit inside a FORM (warning)."},{code:"KL3012",meaning:"Missing BODY block (error), or empty BODY rendering no content (warning)."},{code:"KL3013",meaning:"Duplicate generated element ID: two INPUT NAMEs produce the same ID."},{code:"KL3014",meaning:'Missing ALT text (spec 3.7): an IMAGE or SLIDE has no ALT property. ALT "" is allowed only for purely decorative images (error, with a fix).'},{code:"KL3015",meaning:"Unknown plugin command: no registered plugin provides this plugin:NAME command."},{code:"KL3016",meaning:"Spec version mismatch: the file declares a different // kelik: X.Y version than the compiler implements (warning)."},{code:"KL3017",meaning:"Invalid plugin: a plugin or command shape is malformed, a command is registered twice, or a plugin check() threw."},{code:"KL3019",meaning:"Invalid style value: contains < > { } ; url( or expression(."},{code:"KL3020",meaning:"Misplaced structural command: CELL outside ROW, ROW outside TABLE, a non-ROW child of TABLE, a non-H3/LINK child of SIDEBAR, or SIDEBAR not a direct child of BODY (warning; the content still renders in a fallback form)."},{code:"KL3021",meaning:'Invalid BUDGET format: expected a size such as "20KB", "1500B" or "1.5MB" (decimal units; KiB/MiB binary).'},{code:"KL3022",meaning:"Budget exceeded: the emitted output is larger than the page BUDGET (or the kelik.json default budget). The message reports actual bytes, budget bytes, overage and the largest contributors."},{code:"KL3023",meaning:"Near budget: the emitted output is within 10% of the BUDGET limit (warning; compilation still succeeds)."},{code:"KL3024",meaning:'Invalid HEAD TARGET: the value must be "html" or "canvas" (spec 2.0; the CLI --target flag overrides TARGET, and with neither the target is "html").'},{code:"KL3025",meaning:"Layout structure (spec 3.0): COLUMNS with fewer than 2 or more than 4 column children or a non-DIV/SECTION child; CAROUSEL with a non-SLIDE child or no slides; SLIDE outside CAROUSEL; STICKY outside HEADER (warning; the content still renders in a fallback form)."},{code:"KL3026",meaning:"Invalid size value (spec 3.0; extended spec 3.10): a length-typed property (SIZE, WIDTH, HEIGHT, PADDING, MARGIN, RADIUS, GAP, LINEHEIGHT, IMAGE RADIUS/WIDTH/HEIGHT, page-level STYLE WIDTH \u2014 a px value between 480px and 1600px \u2014 LETTERSPACING, MARGINTOP/MARGINBOTTOM and the px-metric props) is malformed, uses an unsupported unit (supported: px, %, em, rem, vw, vh, ch; bare 0; clamp() where documented), or is out of range (error, with a fix suggesting the likely intended unit)."},{code:"KL3027",meaning:"BACKGROUNDIMAGE without BGALT (spec 3.0): a hero background image needs an accessible description (warning)."},{code:"KL3028",meaning:"Invalid heading ACCENT (spec 3.1): the segment does not occur in the heading TEXT (segments must occur in order and must not overlap), the segment is empty, or the colour is not a valid CSS colour (error, with a fix)."},{code:"KL3029",meaning:"Misplaced CALLBAR content (spec 3.1): CALLBAR holds LINK/BUTTON actions only (2-4 of them) and belongs as a direct child of BODY (warning; other children still render in a fallback form)."},{code:"KL3030",meaning:"Secret in source (spec 3.3): a GitHub-token-shaped string (ghp_/github_pat_/\u2026) or a TOKEN property appears in the source. Tokens are entered at runtime and never written in source or embedded in output (error; remove the secret and rotate it if it was real)."},{code:"KL3031",meaning:"Invalid DATA schema (spec 3.3): table name is not a lowercase slug, a table has no FIELD lines (and no RECORD seeds), a FIELD type is not one of TEXT/EMAIL/PASSWORD/NUMBER/TEL/DATE/MONEY/BOOL/CHOICE/ENUM/URL/IMAGE/RELATION/OWNER, a CHOICE/ENUM field has no options, a field name repeats, two DATA blocks share a table name, or FIELD/RECORD appears outside DATA (error)."},{code:"KL3032",meaning:'Invalid DATA repository reference (spec 3.3): GITHUB is missing or is not "owner/repo", or REPO is not "private"/"public" (error).'},{code:"KL3033",meaning:"PRIVATE fields in a public repository (spec 3.3): a DATA table with PRIVATE fields targets a public GitHub repository. Private client data never goes to a public repo, not even encrypted \u2014 make the repository private (error)."},{code:"KL3034",meaning:'Data binding problem (spec 3.3): DATATABLE/DATAFORM names a table with no DATA block, a write view (EDITABLE TRUE or SUBMIT "direct") has no ACCOUNT block, or a DATA table is never displayed (error for bindings/writes, warning for an unused table).'},{code:"KL3035",meaning:'Invalid ACCOUNT block (spec 3.3): LOGIN is missing or is not "github", a second ACCOUNT block appears, or ACCOUNT declares login on a page with no DATA table (error; warning when unused).'},{code:"KL3036",meaning:'Invalid SUBMIT mode (spec 3.3): expected "direct" or "pr" (error, with a fix).'},{code:"KL3037",meaning:"Invalid FIELD name (spec 3.3): field names are lowercase slugs (a-z, 0-9, _) and must not be the reserved record keys id, created or updated (error)."},{code:"KL3038",meaning:"INCLUDE problem (spec 3.5): the partial path is empty, the file cannot be resolved, includes nest deeper than 16 levels, or an include cycle exists (error)."},{code:"KL3039",meaning:"LAYOUT/PAGES problem (spec 3.5): unknown or unresolvable layout, duplicate LAYOUT, layout without exactly one SLOT, nested layout, a SLOT outside layout merge, or PAGES without a project page list (error; warning for PAGES without pages and layout name mismatch)."},{code:"KL3040",meaning:'Unknown design token (spec 3.5): a TOKEN "name" reference has no matching entry in the project tokens (kelik.json "tokens") (error).'},{code:"KL3041",meaning:'Form delivery problem (spec 3.5): ACTION is not "web3forms" or an https endpoint (error); a FORM without ACTION does not deliver enquiries, a Web3Forms form has a missing/placeholder KEY, KEY is set without the web3forms preset, or an ACTION form has no INPUT fields (warning).'},{code:"KL3042",meaning:"Invalid integration (spec 3.5): ANALYTICS is not a GA4 measurement ID (G-\u2026), or BUSINESS is missing NAME, has an unknown TYPE, or a malformed PHONE/EMAIL/HOURS value (error)."},{code:"KL3043",meaning:"Unknown class (spec 3.4): an element's CLASS names a class that no STYLES block defines (error, with a did-you-mean fix)."},{code:"KL3044",meaning:"Invalid class composition (spec 3.4): EXTENDS names an unknown class, or the EXTENDS chain cycles (error)."},{code:"KL3045",meaning:"Duplicate or malformed class (spec 3.4): two CLASS blocks in one STYLES share a name, or a class name is not a valid identifier (letters, digits, - and _, starting with a letter) (error)."},{code:"KL3046",meaning:"Unused class (spec 3.4): a page STYLES class is never applied on the page (warning)."},{code:"KL3047",meaning:"Interaction target problem (spec 3.7): an ONCLICK verb or SHOWIF names an element id / form field that does not exist, OPEN/CLOSE names something that is not a MODAL, or two elements share one ID (error, with a did-you-mean fix)."},{code:"KL3048",meaning:"Invalid interaction (spec 3.7): unknown ONCLICK verb, malformed element ID, REVEAL outside fade/slide/zoom, malformed COUNTDOWN target or OPENHOURS HOURS, TABS/ACCORDION holding non-TAB/non-ITEM content or no panels, ACTIVE/OPEN out of range, or SHOWIF outside a FORM (error)."},{code:"KL3049",meaning:"Unreachable interaction (spec 3.7): a MODAL nothing opens, or an ID element no ONCLICK references (warning)."},{code:"KL3050",meaning:"Heading order (spec 3.7): the first heading is not H1, a heading level is skipped (H1 then H3), or the page has more than one H1 (warning, with a fix)."},{code:"KL3051",meaning:"Colour contrast (spec 3.7): a text/background pair is below WCAG AA (4.5:1, or 3:1 for large text). The message gives the computed ratio and a suggested replacement colour (warning, with a fix)."},{code:"KL3052",meaning:"Tap target (spec 3.7): a BUTTON or LINK is smaller than 44px tall from its explicit HEIGHT/PADDING/SIZE (warning)."},{code:"KL3053",meaning:"Landmarks (spec 3.7): the page has no MAIN landmark, several NAV landmarks without ARIA labels, or repeated top-level HEADER/FOOTER landmarks (warning)."},{code:"KL3054",meaning:'Accessible name (spec 3.7): a LINK or BUTTON has no text or ARIA label, or its text is non-descriptive ("click here") (warning).'},{code:"KL3055",meaning:"Invalid FONT (spec 3.7): missing SOURCE, unknown font file type, malformed google: source, or WEIGHT outside 100-900/variable (error)."},{code:"KL3056",meaning:"Invalid SEALKEY pin (spec 3.3, audit hardening): a DATA SEALKEY value is not base64 encoding 32 bytes (error, with a fix). A valid pin makes the runtime refuse to seal when schema.json publishes a different seal key."},{code:"KL3062",meaning:"Asset problem (spec 3.7): an image referenced by the page has no entry in the asset manifest, or the manifest is malformed (warning; the original image is used). Run kelik assets to generate responsive variants."},{code:"KL3070",meaning:"Component problem (spec 3.8): USE names no declared COMPONENT (error, with a did-you-mean fix), a COMPONENT is declared twice or has an empty template (error), or a COMPONENT is never used (warning)."},{code:"KL3071",meaning:"Component prop problem (spec 3.8): USE sets an undeclared prop or omits a REQUIRED one, a PROP name is invalid/duplicated, or a {{placeholder}} names no declared PROP (error, with fixes where a correction is mechanical)."},{code:"KL3072",meaning:"Component expansion problem (spec 3.8): a component (indirectly) USEs itself or nests deeper than 16 levels, a template has more than one SLOT, or USE provides slot children to a component without a SLOT (error)."},{code:"KL3073",meaning:"MySQL/PostgreSQL configuration (spec 3.8): a MYSQL/POSTGRES table has no generated-API base URL or the URL is not https (loopback http allowed for development) (error, with fixes). Database connection strings are never valid here \u2014 credentials live only in the API's environment."},{code:"KL3074",meaning:'MySQL/PostgreSQL privacy/submit (spec 3.8): a PUBLIC table declares PRIVATE fields, SUBMIT "pr" on a SQL backend, or ENCRYPTED queue submissions without a SEALKEY (error). Mirrors KL3058 for the generated-API backends.'},{code:"KL3075",meaning:"DATASTATS problem (spec 3.8): no statistic requested (SUM/COUNT/RECENT), SUM names an unknown or non-numeric field, or COUNT/RECENT is not TRUE/FALSE (error, with fixes)."},{code:"KL3076",meaning:"PLAYGROUND problem (spec 3.9): PRESET outside PLAYGROUND, non-PRESET content inside PLAYGROUND, non-CODE content inside PRESET, a missing/empty preset label or code, no presets, a missing or invalid COMPILER bundle URL, or a malformed HEIGHT (error, with fixes)."},{code:"KL3063",meaning:"Relation problem (spec 3.8): a RELATION field names no DATA table, relates across backends/projects, omits its target, or uses ONDELETE SETNULL while REQUIRED; or a DATATABLE JOIN names a target the table does not relate to, or a field the target does not declare (error)."},{code:"KL3064",meaning:"Permission problem (spec 3.8): an OWNER field on the GitHub backend, more than one OWNER field, OWNER REQUIRED on a queue table, PERUSER without ENCRYPTED or without an OWNER field, an invalid ROLES name, or a PERMIT naming an unknown operation/actor or owner-row on a table with no OWNER field (error)."},{code:"KL3065",meaning:"Backend logic problem (spec 3.8): a FUNCTION with no valid Supabase TABLE or bad AUTH, an ON trigger naming an unknown table/function, a SCHEDULE with an invalid cron expression or unknown CALL target, or duplicate FUNCTION/SCHEDULE names (error)."},{code:"KL3066",meaning:"API/query problem (spec 3.8): an API line naming an unknown or GitHub-backend table, a duplicate API declaration, or a DATATABLE PAGE/SEARCH/SORT that is invalid (non-positive page size, unknown field, bad direction) (error)."},{code:"KL3057",meaning:"Supabase configuration (spec 3.7): a SUPABASE table has no/invalid project URL or ANONKEY, or ACCOUNT LOGIN does not match any DATA backend on the page (error, with fixes)."},{code:"KL3058",meaning:"Supabase privacy (spec 3.7): a PUBLIC table declares PRIVATE fields (error \u2014 anonymous reads would expose client data); ENCRYPTED on the GitHub backend is redundant (warning)."},{code:"KL3059",meaning:"ACTION/CALL binding (spec 3.7): invalid or duplicate ACTION, TABLE/DECREMENT/INSERT naming no suitable Supabase table/field, CALL or ROWCALL naming no ACTION, or a bad QTY (error)."},{code:"KL3060",meaning:"Realtime on the wrong backend (spec 3.7): LIVE or ROWCALL on a GitHub-backend table \u2014 realtime channels and RPCs need the Supabase backend (error)."},{code:"KL3061",meaning:"Payments (spec 3.7): unsupported PAYMENT provider, missing/non-Stripe Payment Link, bad LINK amount, PAYBUTTON with nothing to pay with, or AMOUNT naming no FIELD (error)."},{code:"KL3077",meaning:"RECORD type mismatch (spec 3.10): a seed RECORD value does not fit its FIELD type (NUMBER/MONEY not numeric, DATE not a real YYYY-MM-DD date, BOOL not TRUE/FALSE, EMAIL/TEL/URL/IMAGE malformed, a quoted string where a boolean belongs or vice versa), or a RECORD sets a PRIVATE/OWNER field, which cannot be seeded from source (error, with a fix where a correction is mechanical)."},{code:"KL3078",meaning:"RECORD missing required field (spec 3.10): a seed RECORD omits a FIELD declared REQUIRED (error, with a fix inserting a placeholder line)."},{code:"KL3079",meaning:"RECORD unknown field (spec 3.10): a seed RECORD sets a field the DATA table does not declare (error, with a did-you-mean fix)."},{code:"KL3080",meaning:"Untyped DATA collection (spec 3.10): a DATA block declares RECORD seeds but no FIELD schema, so the records cannot be type-checked. Add FIELD declarations to get compile-time checking (warning; compilation succeeds)."},{code:"KL3081",meaning:"RECORD enum value (spec 3.10): a seed RECORD value for a CHOICE/ENUM field is not one of the declared options (error, with a fix naming the closest option)."},{code:"KL3082",meaning:"RECORD duplicate field (spec 3.10): a seed RECORD sets the same field twice (error, with a fix removing the duplicate line)."},{code:"KL3083",meaning:`Field-reference type mismatch (spec 3.10): a DATATABLE FILTER value does not fit the filtered field's type (e.g. FILTER "price=abc" on a NUMBER field, or a CHOICE value outside the declared options) (error, with a fix).`},{code:"KL3084",meaning:"Form field without a usable label (spec 3.10): an INPUT NAME is present but empty, blank or symbol-only, so the rendered label announces nothing useful to screen readers. A wholly missing NAME is KL3002 instead. Give the field a NAME naming what it collects (warning, with a fix)."},{code:"KL3085",meaning:'Request budget exceeded (spec 3.10): the emitted page makes more external requests (distinct http(s) image/video URLs) than the REQUESTS budget (or the kelik.json "requestBudget" default) allows (error; output withheld, stats still measured).'},{code:"KL3086",meaning:'Budget exceeded but relaxed (spec 3.10): the page is over its byte or request budget, but BUDGET/REQUESTS carries RELAXED "reason", so compilation succeeds and the reason is recorded in the proof record (warning).'},{code:"KL3087",meaning:'Invalid REQUESTS format (spec 3.10): expected a whole number of external requests such as "3" (error, with a fix).'},{code:"KL3088",meaning:"RELAXED without a reason (spec 3.10): BUDGET/REQUESTS RELAXED must carry a non-empty reason string, which is recorded in the proof record (error, with a fix)."},{code:"KL3089",meaning:'Form field flows nowhere (spec 3.10): the FORM declares DESTINATIONs but this INPUT has no SEND naming one, so its value would be collected and sent nowhere. Add SEND "<destination>" (error, with a fix).'},{code:"KL3090",meaning:"Form field sent to an undeclared destination (spec 3.10): an INPUT SEND names a destination the FORM does not declare with DESTINATION (or ACTION) (error, with a did-you-mean fix)."},{code:"KL3091",meaning:'Invalid DESTINATION (spec 3.10): a DESTINATION name is not a lowercase slug, repeats another destination ("action" is reserved for the ACTION endpoint), or its endpoint is not "web3forms" or an https URL (error).'},{code:"KL3092",meaning:"Unused DESTINATION (spec 3.10): a declared form destination receives no fields \u2014 no INPUT SENDs to it (warning)."},{code:"KL3093",meaning:"Invalid colour value (spec 3.10): a colour-typed property (COLOR, BACKGROUND, BORDER colours, SHADOW/OVERLAY colours, FOCUSCOLOR and the other colour props, including values arriving via design tokens and classes) is not a valid colour: #RGB/#RGBA/#RRGGBB/#RRGGBBAA, rgb()/rgba()/hsl()/hsla() with valid components, a CSS named colour, or (for BACKGROUND) a gradient whose stops are valid colours. Invalid colours never pass silently into CSS (error, with a fix suggesting the nearest valid form)."},{code:"KL3094",meaning:`Broken local link (spec 3.10): a LINK or ACCENT link targets a local page (e.g. "pricess.html") that is not among the project's known pages (kelik.json "pages"). Fix the path or add the page (error, with a did-you-mean fix). External URLs and #anchors are not existence-checked.`},{code:"KL3095",meaning:"Local link could not be verified (spec 3.10): a LINK or ACCENT link targets a local page, but this compile has no authoritative project page list (single-file compile), so the target's existence cannot be confirmed. Compile the project (kelik build) to verify local links as errors (KL3094) (warning)."},{code:"KL3100",meaning:"Unknown effect or effect option (spec 3.11): the EFFECT kind is not PARTICLES, REVEAL, PARALLAX or GRADIENT, an option does not belong to the kind (e.g. DEPTH on PARTICLES), or an option is set twice (error, with a did-you-mean or remove fix)."},{code:"KL3101",meaning:"Invalid effect option value (spec 3.11): PARTICLES COUNT is not a positive whole number, COLOR/FROM/TO is not a valid colour, SPEED is not slow/normal/fast, LINKED is not TRUE/FALSE, REVEAL STAGGER is outside 0-2000ms, PARALLAX DEPTH is outside 0-1, or GRADIENT ANGLE is outside -360..360 (error, with a fix)."},{code:"KL3102",meaning:'Particle budget exceeded (spec 3.11): one PARTICLES effect exceeds 160 particles, or the page total exceeds 320. Lower COUNT, or record an explicit RELAXED "reason" on the effect (error).'},{code:"KL3103",meaning:'Particle budget exceeded but relaxed (spec 3.11): the page is over its particle budget, but the effect carries RELAXED "reason", so compilation succeeds and the reason is recorded in the proof record (warning).'},{code:"KL3104",meaning:"PARTICLES RELAXED without a reason (spec 3.11): RELAXED must carry a non-empty reason string, which is recorded in the proof record (error, with a fix)."},{code:"KL3105",meaning:"Misplaced EFFECT (spec 3.11): EFFECT lines decorate a SECTION, HEADER, FOOTER or DIV; anywhere else (BODY level, FORM, LIST, \u2026) the effect has no host (error, with a fix)."},{code:"KL3106",meaning:"Duplicate effect (spec 3.11): one container carries two EFFECT lines of the same kind. Keep one line per kind and merge the options (error, with a fix)."},{code:"KL3107",meaning:"Effect has nothing to act on (spec 3.11): PARALLAX on a container with no background image, gradient or particles layer; GRADIENT hidden behind a BACKGROUNDIMAGE; or REVEAL on a container with no revealable children (warning; the effect is skipped)."},{code:"KL3108",meaning:"Gradient contrast (spec 3.11): a GRADIENT stop would drop the container's text below WCAG AA contrast (4.5:1). Pick stops that keep the text readable \u2014 the fix suggests the nearest passing shade (error)."},{code:"KL4001",meaning:"Project file problem: kelik.json cannot be read or is not valid JSON."},{code:"KL4002",meaning:"Invalid project field value in kelik.json."},{code:"KL4080",meaning:"Registry transport problem (spec 3.10): invalid registry URL, a non-https registry URL (http is allowed only for localhost), or a failed registry fetch (error)."},{code:"KL4081",meaning:"Invalid registry index or component source (spec 3.10): the index fails schema validation, or a component file does not parse as COMPONENT blocks / declares a different component than the index promises; nothing is installed (error)."},{code:"KL4082",meaning:"Unknown component name in the chosen registry (spec 3.10) (error)."},{code:"KL4083",meaning:"Template problem (spec 3.10): unknown template name, or kelik new target directory is not empty without --force (error)."}];function So(t){return/^plugin:/i.test(t)?`plugin:${t.slice(7)}`:`plugin:${t}`}function Eo(t){let e=tn.map(r=>({...r,props:r.props.map(i=>({...i})),...r.children?{children:[...r.children]}:{}})),n=new Map;for(let r of t?.plugins??[])for(let i of r.commands)n.set(i.name.replace(/^plugin:/i,"").toUpperCase(),r.name);for(let r of t?.list?.()??[]){let i=So(r.name),a=r.kind==="leaf"?"leaf":r.kind==="container"?"container":"propBlock",s=r.children??(a==="container"?[...wt]:void 0);e.push({name:i,kind:a,props:(r.props??[]).map(o=>({...o})),...s?{children:[...s]}:{},example:r.example??`${i}
END`,...r.description?{description:r.description}:{},plugin:r.plugin??n.get(i.slice(7).toUpperCase())??"plugin"})}return{specVersion:He,compilerVersion:it,language:"Kelik",commands:e,styleProps:rt.map(r=>({...r})),headProps:In.map(r=>({...r})),actions:[...An],inputTypes:[...Cn],fieldTypes:[...Nn],submitModes:[...Qt],repoVisibilities:[...On],loginModes:[...mr],buttonVariants:[...en],shadowPresets:[...Si],textTransforms:[...Ei],imagePositions:[...$n],businessTypes:[...Rn],formProps:Dn.map(r=>({...r})),businessProps:Pn.map(r=>({...r})),targets:[...hr],defaultTarget:xo,errorCodes:wi.map(r=>({...r}))}}var bp=Eo();function hs(t){return tn.find(e=>e.name===t.toUpperCase())}function Ut(t){return t.props.map(e=>e.name)}function Mt(t){return t.props.filter(e=>e.required).map(e=>e.name)}var ms=new Set(["PAGE","HEAD","BODY","STYLE","SCRIPT","END","TITLE","DESCRIPTION","LANGUAGE","AUTHOR","BUDGET","BADGE","TARGET","EDIT","H1","H2","H3","P","TEXT","ITEM","CODE","CELL","HEADER","NAV","MAIN","SECTION","FOOTER","DIV","LIST","TABLE","SIDEBAR","ROW","COLUMNS","CAROUSEL","EFFECT","IMAGE","LINK","BUTTON","INPUT","VIDEO","FORM","SLIDE","CAPTION","POSITION","SOURCE","ALT","WIDTH","HEIGHT","URL","ACTION","TYPE","NAME","PLACEHOLDER","REQUIRED","ACTIVE","VARIANT","BACKGROUND","COLOR","FONT","SIZE","RADIUS","PADDING","MARGIN","ALIGN","WEIGHT","BORDER","DISPLAY","GAP","LINEHEIGHT","STICKY","SHADOW","LETTERSPACING","TRANSFORM","BACKGROUNDIMAGE","OVERLAY","BGALT","MARGINTOP","MARGINBOTTOM","VISIBLE","ACCOUNT","LOGIN","DATA","GITHUB","REPO","FIELD","PRIVATE","SUBMIT","DATATABLE","DATAFORM","DATASTATS","EDITABLE","COMPONENT","USE","PROP","MYSQL","POSTGRES","TRUE","FALSE"]);function Bn(t){return t>=65&&t<=90||t>=97&&t<=122}function gr(t){return t>=48&&t<=57}function br(t){let e=[],n=[],r=t.length,i=0,a=1,s=0;t.charCodeAt(0)===65279&&(i=1,s=1);let o=()=>i-s+1,l=f=>{e.push({kind:"Newline",value:`
`,span:Ie(a,o(),f)}),i+=f,a+=1,s=i},c=()=>{let f=o();i+=1;let h="",b=!1;for(;i<r;){let y=t.charAt(i);if(y==='"'){i+=1,b=!0;break}if(y===`
`||y==="\r")break;if(y==="\\"){let x=t.charAt(i+1);if(x===""||x===`
`||x==="\r"){h+="\\",i+=1;break}x==='"'?h+='"':x==="\\"?h+="\\":x==="n"?h+=`
`:(n.push(me("KL1003",`Invalid escape sequence "\\${x}": treated as "${x}"`,Ie(a,o(),2))),h+=x),i+=2;continue}h+=y,i+=1}let m={line:a,column:f,endLine:a,endColumn:o()};b||n.push(Q("KL1001","Unterminated string: missing closing quote",m)),e.push({kind:"String",value:h,span:m})},d=()=>{let f=o(),h=i;for(;i<r;){let x=t.charCodeAt(i);if(!Bn(x)&&!gr(x))break;i+=1}if(t.charAt(i)===":"&&i+1<r&&Bn(t.charCodeAt(i+1))){for(i+=1;i<r;){let g=t.charCodeAt(i);if(!Bn(g)&&!gr(g))break;i+=1}let x=t.slice(h,i);e.push({kind:"Identifier",value:x,span:Ie(a,f,x.length)});return}let b=t.slice(h,i),m=b.toUpperCase(),y=Ie(a,f,b.length);m==="TRUE"||m==="FALSE"?e.push({kind:"Boolean",value:m,span:y}):ms.has(m)?e.push({kind:"Keyword",value:m,span:y}):e.push({kind:"Identifier",value:b,span:y})},p=()=>{let f=o(),h=i;for(;i<r;){let m=t.charCodeAt(i);if(!Bn(m)&&!gr(m))break;i+=1}let b=t.slice(h,i);n.push(Q("KL1002",`Unexpected "${b}": numbers must be written as quoted strings, e.g. "16px"`,Ie(a,f,b.length)))};for(;i<r;){let f=t.charAt(i),h=t.charCodeAt(i);if(f===" "||f==="	")i+=1;else if(f===`
`)l(1);else if(f==="\r")l(t.charAt(i+1)===`
`?2:1);else if(f==="/"&&t.charAt(i+1)==="/")for(;i<r&&t.charAt(i)!==`
`&&t.charAt(i)!=="\r";)i+=1;else f==='"'?c():Bn(h)?d():gr(h)?p():(n.push(Q("KL1002",`Unexpected character "${f}"`,Ie(a,o(),1))),i+=1)}let u=e[e.length-1];return u!==void 0&&u.kind!=="Newline"&&e.push({kind:"Newline",value:`
`,span:{line:a,column:o(),endLine:a,endColumn:o()}}),e.push({kind:"EOF",value:"",span:{line:a,column:o(),endLine:a,endColumn:o()}}),{tokens:e,diagnostics:n}}var Li=new Set(["H1","H2","H3","P","TEXT","ITEM","CODE","CELL"]),Ai=new Set(["HEADER","NAV","MAIN","SECTION","FOOTER","DIV","LIST","TABLE","SIDEBAR","ROW","COLUMNS","CAROUSEL","CALLBAR"]),yr={IMAGE:"Image",LINK:"Link",BUTTON:"Button",INPUT:"Input",VIDEO:"Video",SLIDE:"Slide"},wo=new Set([...Li,...Ai,...Object.keys(yr),"FORM","DATATABLE","DATAFORM","INCLUDE","SLOT","PAGES","TABS","ACCORDION","MODAL","COUNTDOWN","OPENHOURS","CALL","PAYBUTTON","PLAYGROUND","PRESET","EFFECT"]),Ti=new Set(["BACKGROUND","COLOR","FONT","SIZE","RADIUS","PADDING","MARGIN","WIDTH","HEIGHT","ALIGN","WEIGHT","BORDER","DISPLAY","GAP","LINEHEIGHT","STICKY","SHADOW","LETTERSPACING","TRANSFORM","BACKGROUNDIMAGE","OVERLAY","BGALT","MARGINTOP","MARGINBOTTOM","VISIBLE","RATIOS","VALIGN","JUSTIFY","ANCHOR","ANCHOROFFSET","INSET","MARGINLEFT","MARGINRIGHT","FONTSTYLE","NOWRAP","ELLIPSIS","OVERFLOW","MINHEIGHT","DISABLED","HIDE","PADDINGSMALL","SIZESMALL","WIDTHSMALL","HEIGHTSMALL","BGSIZE","BGPOSITION","FOCUSCOLOR","ASPECT","ASPECTMID","ASPECTSMALL","POSITION","SLIDEWIDTH","WRAP","DOTCOLOR","DOTACTIVECOLOR","BTNBACKGROUND","BTNBORDER","RESULTCOLOR","METACOLOR","TAGBACKGROUND","TAGBORDER","TAGCOLOR","TRACKPAD","MARKER","STROKE","GLOW","BORDERLEFT","BORDERRIGHT","BORDERTOP","BORDERBOTTOM","BLUR","COLUMNS","CLASS","ID","REVEAL","SHOWIF","OPEN","HIDDEN","ARIA"]),To=new Set(["ACTION","KEY","SUBJECT","SUCCESS","ERROR","DESTINATION"]);function K(t){let e=t.value;return typeof e=="string"?e:String(e)}function nn(t){let e=t.value;return typeof e=="boolean"?e:e.trim().toUpperCase()==="TRUE"}function q(t,e){return{line:t.line,column:t.column,endLine:e.endLine,endColumn:e.endColumn}}function _(t){switch(t.kind){case"EOF":return"end of input";case"Newline":return"end of line";case"String":return`string "${K(t)}"`;case"Boolean":return nn(t)?"TRUE":"FALSE";default:return`"${K(t)}"`}}var Un=class{constructor(e,n,r,i=null){ye(this,"tokens");ye(this,"pos",0);ye(this,"diagnostics",[]);ye(this,"registry");ye(this,"declaredVersion");ye(this,"blockStack",[]);this.tokens=e,this.diagnostics.push(...n),this.registry=r,this.declaredVersion=i}peek(e=0){let n=Math.min(this.pos+e,this.tokens.length-1),r=this.tokens[n];return r!==void 0?r:{kind:"EOF",value:"",span:Ie(1,1)}}advance(){let e=this.peek();return e.kind!=="EOF"&&(this.pos+=1),e}get atEof(){return this.peek().kind==="EOF"}wordOf(e){return e.kind==="Keyword"||e.kind==="Identifier"?K(e).toUpperCase():null}isWord(e,n){return this.wordOf(e)===n}skipNewlines(){for(;this.peek().kind==="Newline";)this.advance()}skipToNextLine(){for(;!this.atEof&&this.peek().kind!=="Newline";)this.advance();this.peek().kind==="Newline"&&this.advance()}report(e,n,r,i){let a=Q(e,n,r);i!==void 0&&(a.fix=i),this.diagnostics.push(a)}reportUnclosed(e,n,r){let i=this.peek().span,a=[...this.blockStack].reverse(),s=a[0]??`END ${e}`,o=i.column===1?"":`
`;this.report("KL2002",n,r,{description:`Close the ${e} block with ${s}`,edits:[{line:i.line,column:i.column,endLine:i.line,endColumn:i.column,newText:`${o}${a.join(`
`)}
`}]})}expectEndOfLine(e,n){let r=this.peek();return r.kind==="Newline"?this.advance():(r.kind==="EOF"||(this.report("KL2001",`Expected end of line after ${e}, found ${_(r)}`,r.span),this.skipToNextLine()),n)}consumeEnd(e){let r=this.advance(),i=this.wordOf(this.peek()),a=i===null?null:i.replace(/^PLUGIN:/,"");return a!==null&&(r=this.advance(),a!==e&&this.report("KL2005",`END name mismatch: expected END ${e}, found END ${a}`,r.span,{description:`Change END ${a} to END ${e}`,edits:[{line:r.span.line,column:r.span.column,endLine:r.span.endLine,endColumn:r.span.endColumn,newText:e}]})),this.expectEndOfLine("END",r)}parseProgram(){let e=null;for(;this.skipNewlines(),!this.atEof;){let n=this.peek();this.isWord(n,"PAGE")?e!==null?(this.report("KL2007","Duplicate PAGE block: a program may contain only one PAGE",n.span),this.parsePage()):e=this.parsePage():this.isWord(n,"END")?(this.report("KL2003","Unexpected END outside any block",n.span),this.skipToNextLine()):(this.report("KL2006",`Content outside PAGE: expected PAGE, found ${_(n)}`,n.span),this.skipToNextLine())}return e===null?(this.diagnostics.length===0&&this.report("KL2001","Expected PAGE, found end of input",this.peek().span),null):{kind:"Program",specVersion:He,declaredVersion:this.declaredVersion,page:e,span:e.span}}parseLayoutProgram(){let e=null;for(;this.skipNewlines(),!this.atEof;){let n=this.peek();this.isWord(n,"LAYOUT")?e!==null?(this.report("KL3039","Duplicate LAYOUT block in a layout file: keeping the first",n.span),this.parseLayoutBlock()):e=this.parseLayoutBlock():this.isWord(n,"END")?(this.report("KL2003","Unexpected END outside any block",n.span),this.skipToNextLine()):(this.report("KL3039",`Content outside LAYOUT: a layout file must contain one LAYOUT block, found ${_(n)}`,n.span),this.skipToNextLine())}return e===null&&this.diagnostics.length===0&&this.report("KL3039","Expected LAYOUT, found end of input",this.peek().span),e}parseStylesProgram(){let e=null;for(;this.skipNewlines(),!this.atEof;){let n=this.peek();if(this.isWord(n,"STYLES"))e!==null?(this.report("KL3005","Duplicate STYLES block in a styles file: keeping the first",n.span),this.parseStyles()):e=this.parseStyles();else if(this.isWord(n,"PAGE")){let r=this.parsePage();e===null&&(e=r.styles)}else if(this.isWord(n,"LAYOUT")){let r=this.parseLayoutBlock();e===null&&(e=r.styles)}else this.isWord(n,"END")?(this.report("KL2003","Unexpected END outside any block",n.span),this.skipToNextLine()):(this.report("KL2001",`Expected STYLES in a styles file, found ${_(n)}`,n.span),this.skipToNextLine())}return e===null&&this.diagnostics.length===0&&this.report("KL3043","Expected STYLES, found end of input",this.peek().span),e}parseLayoutBlock(){let e=this.advance();this.blockStack.push("END LAYOUT");let n=e,r=null,i=this.peek();i.kind==="String"?(n=this.advance(),r=K(n),n=this.expectEndOfLine("LAYOUT",n)):(this.report("KL2001",`Expected a string after LAYOUT, found ${_(i)}`,i.span),this.skipToNextLine());let a={kind:"Layout",name:r,head:null,style:null,body:null,styles:null,fonts:[],span:e.span};for(;;){if(this.skipNewlines(),this.atEof){this.reportUnclosed("LAYOUT","Unclosed LAYOUT block: missing END LAYOUT",e.span);break}let s=this.peek(),o=this.wordOf(s);if(o==="END"){n=this.consumeEnd("LAYOUT");break}if(o==="HEAD"){let l=this.parseHead();n={...s,span:l.span},a.head!==null?this.report("KL3005","Duplicate HEAD block in layout: keeping the first HEAD",l.span):a.head=l}else if(o==="STYLE"){let l=this.parseStyle();n={...s,span:l.span},a.style!==null?this.report("KL3005","Duplicate STYLE block in layout: keeping the first STYLE",l.span):a.style=l}else if(o==="FONT"){let l=this.parseFont();n={...s,span:l.span},a.fonts.push(l)}else if(o==="STYLES"){let l=this.parseStyles();n={...s,span:l.span},a.styles!==null?this.report("KL3005","Duplicate STYLES block in layout: keeping the first STYLES",l.span):a.styles=l}else if(o==="BODY"){let l=this.parseBody();n={...s,span:l.span},a.body!==null?this.report("KL3005","Duplicate BODY block in layout: keeping the first BODY",l.span):a.body=l}else o==="LAYOUT"?(this.report("KL3039","Layouts cannot nest: a LAYOUT file cannot declare another LAYOUT",s.span),this.skipToNextLine()):(this.report("KL2001",`Expected HEAD, STYLE, BODY or END LAYOUT in a layout file, found ${_(s)}`,s.span),this.skipToNextLine())}return this.blockStack.pop(),a.span=q(e.span,n.span),a}parseComponentProgram(){let e=[];for(;this.skipNewlines(),!this.atEof;){let n=this.peek();this.isWord(n,"COMPONENT")?e.push(this.parseComponent()):this.isWord(n,"END")?(this.report("KL2003","Unexpected END outside any block",n.span),this.skipToNextLine()):(this.report("KL3070",`Content outside COMPONENT: a component file must contain COMPONENT blocks only, found ${_(n)}`,n.span),this.skipToNextLine())}return e.length===0&&this.diagnostics.length===0&&this.report("KL3070","Expected COMPONENT, found end of input",this.peek().span),e}parseFragmentChildren(){let e=[];for(;;){if(this.skipNewlines(),this.atEof)return e;let n=this.peek(),r=this.wordOf(n);if(r==="END"){this.report("KL2003","Unexpected END in a partial file: partials hold body commands only, with no wrapping block",n.span),this.skipToNextLine();continue}let i=r===null?null:this.parseBodyChild(r);i!==null?e.push(i):(this.report("KL2001",`Expected a body command in a partial file, found ${_(n)}`,n.span),this.skipToNextLine())}}parsePage(){let e=this.advance();this.blockStack.push("END PAGE");let n=e,r=null,i=this.peek();i.kind==="String"?(n=this.advance(),r=K(n)):i.kind==="Newline"||i.kind==="EOF"?this.report("KL2001",`Expected a string after PAGE, found ${_(i)}`,i.span):(this.report("KL2001",`Expected a string after PAGE, found ${_(i)}`,i.span),this.skipToNextLine(),n=e),r!==null&&(n=this.expectEndOfLine("PAGE",n));let a={kind:"Page",name:r,head:null,style:null,body:null,script:null,account:null,data:[],layout:null,business:null,styles:null,fonts:[],actions:[],payments:[],functions:[],triggers:[],schedules:[],apis:[],components:[],span:e.span};for(;;){if(this.skipNewlines(),this.atEof){this.reportUnclosed("PAGE","Unclosed PAGE block: missing END PAGE",e.span);break}let s=this.peek(),o=this.wordOf(s);if(o==="END"){n=this.consumeEnd("PAGE");break}if(o==="HEAD"){let l=this.parseHead();n={...s,span:l.span},a.head!==null?this.report("KL3005","Duplicate HEAD block: keeping the first HEAD",l.span):a.head=l}else if(o==="STYLE"){let l=this.parseStyle();n={...s,span:l.span},a.style!==null?this.report("KL3005","Duplicate STYLE block: keeping the first STYLE",l.span):a.style=l}else if(o==="BODY"){let l=this.parseBody();n={...s,span:l.span},a.body!==null?this.report("KL3005","Duplicate BODY block: keeping the first BODY",l.span):a.body=l}else if(o==="SCRIPT"){let l=this.parseScript();n={...s,span:l.span},a.script!==null?this.report("KL3005","Duplicate SCRIPT block: keeping the first SCRIPT",l.span):a.script=l}else if(o==="ACCOUNT"){let l=this.parseAccount();n={...s,span:l.span},a.account!==null?this.report("KL3035","Duplicate ACCOUNT block: keeping the first ACCOUNT",l.span):a.account=l}else if(o==="DATA"){let l=this.parseData();n={...s,span:l.span},a.data.push(l)}else if(o==="ACTION"){let l=this.parseAction();n={...s,span:l.span},a.actions.push(l)}else if(o==="PAYMENT"){let l=this.parsePayment();n={...s,span:l.span},a.payments.push(l)}else if(o==="FUNCTION"){let l=this.parseFunction();n={...s,span:l.span},a.functions.push(l)}else if(o==="SCHEDULE"){let l=this.parseSchedule();n={...s,span:l.span},a.schedules.push(l)}else if(o==="ON"){let l=this.parseTrigger();l!==null&&(n={...s,span:l.span},a.triggers.push(l))}else if(o==="API"){let l=this.parseApi();l!==null&&(n={...s,span:l.span},a.apis.push(l))}else if(o==="COMPONENT"){let l=this.parseComponent();n={...s,span:l.span},a.components.push(l)}else if(o==="LAYOUT"){let l=this.parseLayoutDecl();n={...s,span:l.span},a.layout!==null?this.report("KL3039","Duplicate LAYOUT declaration: keeping the first LAYOUT",l.span):a.layout=l}else if(o==="BUSINESS"){let l=this.parseBusiness();n={...s,span:l.span},a.business!==null?this.report("KL3042","Duplicate BUSINESS block: keeping the first BUSINESS",l.span):a.business=l}else if(o==="FONT"){let l=this.parseFont();n={...s,span:l.span},a.fonts.push(l)}else if(o==="STYLES"){let l=this.parseStyles();n={...s,span:l.span},a.styles!==null?this.report("KL3005","Duplicate STYLES block: keeping the first STYLES",l.span):a.styles=l}else this.report("KL2001",`Expected HEAD, STYLE, BODY, SCRIPT, ACCOUNT, DATA, ACTION, PAYMENT, FUNCTION, SCHEDULE, ON, API, COMPONENT, LAYOUT, BUSINESS, FONT or END PAGE, found ${_(s)}`,s.span),this.skipToNextLine()}return this.blockStack.pop(),a.span=q(e.span,n.span),a}parsePropLine(){let e=this.peek(),n=this.wordOf(e);if(n===null)return this.report("KL2001",`Expected a property name, found ${_(e)}`,e.span),this.skipToNextLine(),null;if(this.advance(),n==="ON"&&this.isWord(this.peek(),"CLICK")){this.advance();let a=this.peek(),s=this.wordOf(a);if(s===null)return this.report("KL3048",`Expected an interaction verb after ON CLICK (TOGGLE, SHOW, HIDE, OPEN, CLOSE, COPY, SHARE), found ${_(a)}`,a.span),this.skipToNextLine(),null;this.advance();let o="",l=a;if(this.peek().kind==="String"){let c=this.advance();o=K(c),l=c}return this.expectEndOfLine("ONCLICK",l),{name:"ONCLICK",value:o===""?s:`${s} ${o}`,span:q(e.span,l.span),valueSpan:l.span}}if(n==="DESTINATION"){let a=this.peek();if(a.kind!=="String")return this.report("KL2001",`Expected a quoted destination name after DESTINATION, found ${_(a)}`,a.span),this.skipToNextLine(),null;this.advance();let s=this.peek();return s.kind!=="String"?(this.report("KL2001",`Expected a quoted endpoint URL (or "web3forms") after DESTINATION "${K(a)}", found ${_(s)}`,s.span),this.skipToNextLine(),null):(this.advance(),this.expectEndOfLine(n,s),{name:n,value:K(s),arg:K(a),span:q(a.span,s.span),valueSpan:s.span})}if((n==="BUDGET"||n==="REQUESTS")&&this.isWord(this.peek(),"RELAXED")){this.advance();let a="",s=e;if(this.peek().kind==="String"){let o=this.advance();a=K(o),s=o}return this.expectEndOfLine(n,s),{name:n,value:"",relaxed:a,span:q(e.span,s.span)}}if(this.isWord(this.peek(),"TOKEN")){this.advance();let a=this.peek();return a.kind!=="String"?(this.report("KL2001",`Expected a quoted token name after TOKEN, found ${_(a)}`,a.span),this.skipToNextLine(),null):(this.advance(),this.expectEndOfLine(n,a),{name:n,value:"",token:K(a),span:q(e.span,a.span),valueSpan:a.span})}let r=this.peek(),i;if(r.kind==="String")i=K(r);else if(r.kind==="Boolean")i=nn(r);else if(r.kind==="Keyword"||r.kind==="Identifier")i=K(r);else return this.report("KL2001",`Expected a value after ${n}, found ${_(r)}`,r.span),this.skipToNextLine(),null;if(this.advance(),(n==="BUDGET"||n==="REQUESTS")&&this.isWord(this.peek(),"RELAXED")){this.advance();let a="",s=r;if(this.peek().kind==="String"){let o=this.advance();a=K(o),s=o}return this.expectEndOfLine(n,s),{name:n,value:i,relaxed:a,span:q(e.span,s.span),valueSpan:r.span}}return this.expectEndOfLine(n,r),{name:n,value:i,span:q(e.span,r.span),valueSpan:r.span}}parsePropBlockBody(e,n){let r=[],i=n;for(;;){if(this.skipNewlines(),this.atEof)return this.reportUnclosed(e,`Unclosed ${e} block: missing END`,n.span),{props:r,last:i,closed:!1};if(this.isWord(this.peek(),"END"))return i=this.consumeEnd(e),{props:r,last:i,closed:!0};let a=this.parsePropLine();a!==null&&(r.push(a),i={...this.peek(),span:a.span})}}parseHead(){let e=this.advance();this.blockStack.push("END HEAD"),this.expectEndOfLine("HEAD",e);let{props:n,last:r}=this.parsePropBlockBody("HEAD",e);return this.blockStack.pop(),{kind:"Head",props:n,span:q(e.span,r.span)}}parseLayoutDecl(){let e=this.advance(),n="",r=e,i=this.peek();return i.kind==="String"?(this.advance(),n=K(i),r=i):(this.report("KL2001",`Expected a quoted layout name after LAYOUT, found ${_(i)}`,i.span),this.skipToNextLine()),n!==""&&(r=this.expectEndOfLine("LAYOUT",r)),{name:n,span:q(e.span,r.span)}}parseBusiness(){let e=this.advance();this.blockStack.push("END BUSINESS"),this.expectEndOfLine("BUSINESS",e);let{props:n,last:r}=this.parsePropBlockBody("BUSINESS",e);return this.blockStack.pop(),{kind:"Business",props:n,span:q(e.span,r.span)}}parseAccount(){let e=this.advance();this.blockStack.push("END ACCOUNT"),this.expectEndOfLine("ACCOUNT",e);let{props:n,last:r}=this.parsePropBlockBody("ACCOUNT",e);return this.blockStack.pop(),{kind:"Account",props:n,span:q(e.span,r.span)}}parseFieldLine(){let e=this.advance(),n=this.peek();if(n.kind!=="String")return this.report("KL2001",`Expected a quoted field name after FIELD, found ${_(n)}`,n.span),this.skipToNextLine(),null;this.advance();let r=this.peek(),i=this.wordOf(r);if(i===null)return this.report("KL2001",`Expected a field type after FIELD "${K(n)}", found ${_(r)}`,r.span),this.skipToNextLine(),null;this.advance();let a=!1,s=!1,o=!1,l=!1,c,d,p,u=r;if((i==="CHOICE"||i==="ENUM")&&this.peek().kind==="String"){let f=this.advance();c=K(f).split(",").map(h=>h.trim()).filter(h=>h!==""),u=f}if(i==="RELATION"&&this.peek().kind==="String"){let f=this.advance();d=K(f),u=f}for(;;){let f=this.wordOf(this.peek());if(f==="PRIVATE")a=!0,u=this.advance();else if(f==="REQUIRED")s=!0,u=this.advance();else if(f==="ENCRYPTED")o=!0,a=!0,u=this.advance();else if(f==="PERUSER")l=!0,u=this.advance();else if(f==="ONDELETE"){this.advance();let h=this.peek(),b=this.wordOf(h);if(b!==null)p=b,u=this.advance();else{this.report("KL2001",`Expected RESTRICT, CASCADE or SETNULL after ONDELETE, found ${_(h)}`,h.span),u=h;break}}else break}return u=this.expectEndOfLine("FIELD",u),{name:K(n),type:i,private:a,required:s,...o?{encrypted:!0}:{},...c!==void 0?{choices:c}:{},...d!==void 0?{relation:d}:{},...p!==void 0?{onDelete:p}:{},...i==="OWNER"?{owner:!0}:{},...l?{perUser:!0}:{},span:q(e.span,u.span),nameSpan:n.span}}parseData(){let e=this.advance();this.blockStack.push("END DATA");let n=e,r="",i=null,a,s="github",o=null,l,c=null,d,p=this.peek();if(p.kind==="String"?(this.advance(),r=K(p),n=p):(this.report("KL2001",`Expected a quoted table name after DATA, found ${_(p)}`,p.span),this.skipToNextLine()),this.isWord(this.peek(),"GITHUB")){this.advance();let m=this.peek();m.kind==="String"?(this.advance(),i=K(m),a=m.span,n=m):(this.report("KL2001",`Expected a quoted "owner/repo" after GITHUB, found ${_(m)}`,m.span),this.skipToNextLine())}else if(this.isWord(this.peek(),"SUPABASE")){s="supabase",n=this.advance();let m=this.peek();m.kind==="String"&&(this.advance(),o=K(m),l=m.span,n=m)}else if(this.isWord(this.peek(),"MYSQL")||this.isWord(this.peek(),"POSTGRES")){s=this.wordOf(this.peek())==="MYSQL"?"mysql":"postgres",n=this.advance();let y=this.peek();y.kind==="String"&&(this.advance(),c=K(y),d=y.span,n=y)}r!==""&&(n=this.expectEndOfLine("DATA",n));let u=[],f=[],h=[],b=!1;for(;this.skipNewlines(),!this.atEof;){let m=this.peek();if(this.isWord(m,"END")){n=this.consumeEnd("DATA"),b=!0;break}let y=this.wordOf(m);if(y==="RECORD"){let g=this.parseRecord();h.push(g),n={...m,span:g.span};continue}if(y==="FIELD"){let g=this.parseFieldLine();g!==null&&(f.push(g),n={...m,span:g.span});continue}if(y==="GITHUB"){let g=this.parsePropLine();g!==null&&(typeof g.value=="string"&&i===null&&(i=g.value,a=g.valueSpan),u.push(g),n={...m,span:g.span});continue}if(y==="SUPABASE"){let g=this.parsePropLine();g!==null&&(s="supabase",typeof g.value=="string"&&o===null&&(o=g.value,l=g.valueSpan),u.push(g),n={...m,span:g.span});continue}if(y==="MYSQL"||y==="POSTGRES"){let g=this.parsePropLine();g!==null&&(s=y==="MYSQL"?"mysql":"postgres",typeof g.value=="string"&&c===null&&(c=g.value,d=g.valueSpan),u.push(g),n={...m,span:g.span});continue}let x=this.parsePropLine();x!==null&&(u.push(x),n={...m,span:x.span})}return b||this.reportUnclosed("DATA","Unclosed DATA block: missing END",e.span),this.blockStack.pop(),{kind:"Data",name:r,backend:s,repo:i,...a?{repoSpan:a}:{},supabaseUrl:o,...l?{supabaseSpan:l}:{},apiUrl:c,...d?{apiSpan:d}:{},props:u,fields:f,records:h,span:q(e.span,n.span)}}parseRecord(){let e=this.advance();this.blockStack.push("END RECORD");let n=this.expectEndOfLine("RECORD",e),r=[],i=!1;for(;this.skipNewlines(),!this.atEof;){let a=this.peek();if(this.isWord(a,"END")){n=this.consumeEnd("RECORD"),i=!0;break}if(a.kind!=="String"){this.report("KL2001",`Expected a quoted field name in RECORD, found ${_(a)}: write "field" "value" lines`,a.span),this.skipToNextLine();continue}let s=this.advance(),o=this.peek();if(o.kind!=="String"&&o.kind!=="Boolean"){this.report("KL2001",`Expected a quoted value (or TRUE/FALSE) after "${K(s)}" in RECORD, found ${_(o)}`,o.span),this.skipToNextLine();continue}this.advance(),n=this.expectEndOfLine("RECORD",o),r.push({name:K(s),value:o.kind==="Boolean"?nn(o):K(o),span:q(s.span,o.span),nameSpan:s.span,valueSpan:o.span})}return i||this.reportUnclosed("RECORD","Unclosed RECORD block: missing END RECORD",e.span),this.blockStack.pop(),{values:r,span:q(e.span,n.span)}}parseComponent(){let e=this.advance();this.blockStack.push("END COMPONENT");let n=e,r="",i,a=this.peek();a.kind==="String"?(this.advance(),r=K(a),i=a.span,n=a):(this.report("KL2001",`Expected a quoted component name after COMPONENT, found ${_(a)}`,a.span),this.skipToNextLine()),r!==""&&(n=this.expectEndOfLine("COMPONENT",n));let s=[],o=[],l=!1;for(;this.skipNewlines(),!this.atEof;){let c=this.peek(),d=this.wordOf(c);if(d==="END"){n=this.consumeEnd("COMPONENT"),l=!0;break}if(d==="PROP"){let u=this.parseComponentProp();u!==null&&(s.push(u),n={...c,span:u.span});continue}let p=d===null?null:this.parseBodyChild(d);p!==null?(o.push(p),n={...c,span:p.span}):(this.report("KL2001",`Expected a PROP line, a body command or END COMPONENT inside COMPONENT, found ${_(c)}`,c.span),this.skipToNextLine())}return l||this.reportUnclosed("COMPONENT","Unclosed COMPONENT block: missing END COMPONENT",e.span),this.blockStack.pop(),{kind:"Component",name:r,props:s,body:o,span:q(e.span,n.span),...i?{nameSpan:i}:{}}}parseComponentProp(){let e=this.advance(),n=e,r=this.peek();if(r.kind!=="String")return this.report("KL2001",`Expected a quoted prop name after PROP, found ${_(r)}`,r.span),this.skipToNextLine(),null;this.advance();let i=K(r);n=r;let a="TEXT",s=this.peek(),o=this.wordOf(s);o!==null&&s.kind!=="String"&&(this.advance(),a=o,n=s);let l=null,c=!1;for(;;){let d=this.peek();if(d.kind==="String"){this.advance(),l=K(d),n=d;continue}if(this.isWord(d,"REQUIRED")){this.advance(),c=!0,n=d;continue}break}return n=this.expectEndOfLine("PROP",n),{name:i,type:a,defaultValue:l,required:c,span:q(e.span,n.span),nameSpan:r.span}}parseUse(){let e=this.advance(),n=e,r="",i,a=this.peek();a.kind==="String"?(this.advance(),r=K(a),i=a.span,n=a):(this.report("KL2001",`Expected a quoted component name after USE, found ${_(a)}`,a.span),this.skipToNextLine()),r!==""&&(n=this.expectEndOfLine("USE",n));let s=[],o=[];if(this.isUsePropStart(this.peekAfterNewlines())){for(this.blockStack.push("END USE");;){if(this.skipNewlines(),this.atEof){this.reportUnclosed("USE","Unclosed USE block: missing END USE",e.span);break}let c=this.peek(),d=this.wordOf(c);if(d==="END"){n=this.consumeEnd("USE");break}if(this.isUsePropStart(c)){let u=this.parseUsePropLine();u!==null&&(s.push(u),n={...c,span:u.span});continue}let p=d===null?null:this.parseBodyChild(d);p!==null?(o.push(p),n={...c,span:p.span}):(this.report("KL2001",`Expected a prop line (name "value"), a body command or END USE inside USE, found ${_(c)}`,c.span),this.skipToNextLine())}this.blockStack.pop()}return{kind:"Use",component:r,values:s,children:o,span:q(e.span,n.span),...i?{nameSpan:i}:{}}}parseUsePropLine(){let e=this.advance(),n=K(e).toLowerCase(),r=this.peek(),i;if(r.kind==="String")i=K(r);else if(r.kind==="Boolean")i=nn(r);else return this.report("KL2001",`Expected a quoted value after ${n} in USE, found ${_(r)}`,r.span),this.skipToNextLine(),null;return this.advance(),this.expectEndOfLine(n,r),{name:n,value:i,span:q(e.span,r.span),valueSpan:r.span}}isUsePropStart(e){if(e===null)return!1;if(e.kind==="Identifier")return!0;if(e.kind!=="Keyword")return!1;let n=this.wordOf(e);if(n===null||n==="END"||Li.has(n)||Ai.has(n)||n in yr||new Set(["FORM","DATATABLE","DATAFORM","DATASTATS","INCLUDE","SLOT","PAGES","TABS","TAB","ACCORDION","MODAL","COUNTDOWN","OPENHOURS","CALL","PAYBUTTON","USE","FIELD","EFFECT"]).has(n))return!1;let i=this.tokens.indexOf(e),a=i>=0?this.tokens[i+1]:void 0;return a!==void 0&&(a.kind==="String"||a.kind==="Boolean")}peekAfterNewlines(){let e=this.pos;for(;e<this.tokens.length&&this.tokens[e]?.kind==="Newline";)e++;return this.tokens[e]??null}parseAction(){let e=this.advance();this.blockStack.push("END ACTION");let n=e,r="",i=this.peek();i.kind==="String"?(this.advance(),r=K(i),n=i):(this.report("KL2001",`Expected a quoted action name after ACTION, found ${_(i)}`,i.span),this.skipToNextLine()),r!==""&&(n=this.expectEndOfLine("ACTION",n));let{props:a,last:s}=this.parsePropBlockBody("ACTION",e);return n=s,this.blockStack.pop(),{kind:"Action",name:r,props:a,span:q(e.span,n.span)}}parseFunction(){let e=this.advance();this.blockStack.push("END FUNCTION");let n=e,r="",i=this.peek();i.kind==="String"?(this.advance(),r=K(i),n=i):(this.report("KL2001",`Expected a quoted function name after FUNCTION, found ${_(i)}`,i.span),this.skipToNextLine()),r!==""&&(n=this.expectEndOfLine("FUNCTION",n));let{props:a,last:s}=this.parsePropBlockBody("FUNCTION",e);return n=s,this.blockStack.pop(),{kind:"Function",name:r,props:a,span:q(e.span,n.span)}}parseSchedule(){let e=this.advance();this.blockStack.push("END SCHEDULE");let n=e,r="",i=this.peek();i.kind==="String"?(this.advance(),r=K(i),n=i):(this.report("KL2001",`Expected a quoted schedule name after SCHEDULE, found ${_(i)}`,i.span),this.skipToNextLine()),r!==""&&(n=this.expectEndOfLine("SCHEDULE",n));let{props:a,last:s}=this.parsePropBlockBody("SCHEDULE",e);return n=s,this.blockStack.pop(),{kind:"Schedule",name:r,props:a,span:q(e.span,n.span)}}parseTrigger(){let e=this.advance(),n=this.peek(),r=this.wordOf(n);if(r!=="INSERT"&&r!=="UPDATE"&&r!=="DELETE")return this.report("KL2001",`Expected INSERT, UPDATE or DELETE after ON, found ${_(n)}`,n.span),this.skipToNextLine(),null;this.advance();let i=this.peek();if(i.kind!=="String")return this.report("KL2001",`Expected a quoted table name after ON ${r}, found ${_(i)}`,i.span),this.skipToNextLine(),null;this.advance();let a=this.peek();if(!this.isWord(a,"CALL"))return this.report("KL2001",`Expected CALL after ON ${r} "${K(i)}", found ${_(a)}`,a.span),this.skipToNextLine(),null;this.advance();let s=this.peek();if(s.kind!=="String")return this.report("KL2001",`Expected a quoted function name after CALL, found ${_(s)}`,s.span),this.skipToNextLine(),null;this.advance();let o=this.expectEndOfLine("ON",s);return{kind:"Trigger",event:r,table:K(i),call:K(s),span:q(e.span,o.span)}}parseApi(){let e=this.advance(),n=this.peek();if(n.kind!=="String")return this.report("KL2001",`Expected a quoted table name after API, found ${_(n)}`,n.span),this.skipToNextLine(),null;this.advance();let r=this.peek(),i=this.wordOf(r);if(i!=="PUBLIC"&&i!=="AUTHENTICATED")return this.report("KL2001",`Expected PUBLIC or AUTHENTICATED after API "${K(n)}", found ${_(r)}`,r.span),this.skipToNextLine(),null;this.advance();let a=this.expectEndOfLine("API",r);return{kind:"Api",table:K(n),access:i==="PUBLIC"?"public":"authenticated",span:q(e.span,a.span)}}parsePayment(){let e=this.advance();this.blockStack.push("END PAYMENT");let n=e,r="",i=this.peek();i.kind==="String"?(this.advance(),r=K(i),n=i):(this.report("KL2001",`Expected a quoted provider after PAYMENT, found ${_(i)}`,i.span),this.skipToNextLine()),r!==""&&(n=this.expectEndOfLine("PAYMENT",n));let a=[],s=[],o=!1;for(;this.skipNewlines(),!this.atEof;){let l=this.peek();if(this.isWord(l,"END")){n=this.consumeEnd("PAYMENT"),o=!0;break}if(this.wordOf(l)==="LINK"){this.advance();let d=this.peek();if(d.kind!=="String"){this.report("KL2001",`Expected a quoted URL or amount after LINK, found ${_(d)}`,d.span),this.skipToNextLine();continue}this.advance();let p=this.peek();p.kind==="String"?(this.advance(),a.push({amount:K(d),url:K(p),span:q(l.span,p.span)}),n=p):(a.push({amount:"",url:K(d),span:q(l.span,d.span)}),n=d),n=this.expectEndOfLine("LINK",n);continue}let c=this.parsePropLine();c!==null&&(s.push(c),n={...l,span:c.span})}return o||this.reportUnclosed("PAYMENT","Unclosed PAYMENT block: missing END",e.span),this.blockStack.pop(),{kind:"Payment",provider:r,links:a,props:s,span:q(e.span,n.span)}}peekWordAfterNewlines(){let e=0;for(;this.peek(e).kind==="Newline";)e+=1;return this.wordOf(this.peek(e))}parseDataView(e){let n=this.advance(),r=n,i="",a=this.peek();a.kind==="String"?(this.advance(),i=K(a),r=a):(this.report("KL2001",`Expected a quoted table name after ${e}, found ${_(a)}`,a.span),this.skipToNextLine()),i!==""&&(r=this.expectEndOfLine(e,r));let s=e==="DATATABLE"?new Set(["TITLE","EDITABLE","LIVE","ROWCALL","ROWCALLLABEL","FILTER"]):e==="DATASTATS"?new Set(["TITLE","SUM","COUNT","RECENT"]):new Set(["TITLE","SUBMIT","BUTTON"]),o=this.peekWordAfterNewlines(),l=[];if(o!==null&&s.has(o)){this.blockStack.push(`END ${e}`);let c=this.parsePropBlockBody(e,n);l=c.props,r=c.last,this.blockStack.pop()}return{kind:e==="DATATABLE"?"DataTable":e==="DATASTATS"?"DataStats":"DataForm",table:i,props:l,span:q(n.span,r.span)}}parseCall(){let e=this.advance(),n=e,r="",i=null,a=this.peek();if(a.kind==="String"){this.advance(),r=K(a),n=a;let l=this.peek();l.kind==="String"&&(this.advance(),i=K(l),n=l)}else this.report("KL2001",`Expected a quoted action name after CALL, found ${_(a)}`,a.span),this.skipToNextLine();r!==""&&(n=this.expectEndOfLine("CALL",n));let s=[],o=this.peekWordAfterNewlines();if(o!==null&&o!=="END"&&!wo.has(o)){this.blockStack.push("END CALL");let l=this.parsePropBlockBody("CALL",e);s=l.props,n=l.last,this.blockStack.pop()}return{kind:"Call",action:r,label:i,props:s,span:q(e.span,n.span)}}parsePayButton(){let e=this.advance(),n=e,r=null,i=this.peek();i.kind==="String"&&(this.advance(),r=K(i),n=i),n=this.expectEndOfLine("PAYBUTTON",n);let a=[],s=this.peekWordAfterNewlines();if(s!==null&&["LINK","AMOUNT","ORDER","SUCCESS"].includes(s)){this.blockStack.push("END PAYBUTTON");let o=this.parsePropBlockBody("PAYBUTTON",e);a=o.props,n=o.last,this.blockStack.pop()}return{kind:"PayButton",label:r,props:a,span:q(e.span,n.span)}}parseStyle(){let e=this.advance();this.blockStack.push("END STYLE");let n=this.expectEndOfLine("STYLE",e),r=[],i=[];for(;;){if(this.skipNewlines(),this.atEof){this.reportUnclosed("STYLE","Unclosed STYLE block: missing END STYLE",e.span);break}let a=this.peek();if(this.isWord(a,"END")){n=this.consumeEnd("STYLE");break}let s=this.wordOf(a);if(s===null){this.report("KL2001",`Expected a style property or element block, found ${_(a)}`,a.span),this.skipToNextLine();continue}let o=this.peek(1);if(o.kind==="Newline"||o.kind==="EOF"){let l=this.parseStyleRule(s);i.push(l),n={...a,span:l.span}}else{let l=this.parsePropLine();l!==null&&(r.push(l),n={...a,span:l.span})}}return this.blockStack.pop(),{kind:"Style",props:r,rules:i,span:q(e.span,n.span)}}parseStyles(){let e=this.advance();this.blockStack.push("END STYLES");let n=this.expectEndOfLine("STYLES",e),r=[];for(;;){if(this.skipNewlines(),this.atEof){this.reportUnclosed("STYLES","Unclosed STYLES block: missing END STYLES",e.span);break}let i=this.peek();if(this.isWord(i,"END")){n=this.consumeEnd("STYLES");break}if(this.isWord(i,"CLASS")){let a=this.parseClass();r.push(a),n={...i,span:a.span};continue}this.report("KL2001",`Expected a CLASS block or END STYLES in STYLES, found ${_(i)}`,i.span),this.skipToNextLine()}return this.blockStack.pop(),{kind:"Styles",classes:r,span:q(e.span,n.span)}}parseClass(){let e=this.advance(),n=this.peek(),r="",i=e.span;n.kind==="String"?(this.advance(),r=K(n),i=n.span):this.report("KL2001",`Expected a quoted class name after CLASS, found ${_(n)}`,n.span);let a,s=n.kind==="String"?n:e;if(this.isWord(this.peek(),"EXTENDS")){this.advance();let d=this.peek();d.kind==="String"?(this.advance(),a=K(d),s=d):this.report("KL2001",`Expected a quoted base class name after EXTENDS, found ${_(d)}`,d.span)}s=this.expectEndOfLine("CLASS",s),this.blockStack.push("END CLASS");let o=[],l={},c={HOVER:"hover",ACTIVE:"active",FOCUS:"focus",MOBILE:"mobile",TABLET:"tablet"};for(;;){if(this.skipNewlines(),this.atEof){this.reportUnclosed("CLASS",`Unclosed CLASS "${r}" block: missing END CLASS`,e.span);break}let d=this.peek();if(this.isWord(d,"END")){s=this.consumeEnd("CLASS");break}let p=this.wordOf(d);if(p!==null&&c[p]!==void 0&&this.peek(1).kind==="Newline"){let f=this.advance();this.blockStack.push(`END ${p}`),this.expectEndOfLine(p,f);let h=[],b=f;for(;;){if(this.skipNewlines(),this.atEof){this.reportUnclosed(p,`Unclosed ${p} variant in CLASS "${r}": missing END`,f.span);break}let y=this.peek();if(this.isWord(y,"END")){b=this.consumeEnd(p);break}let x=this.parsePropLine();x!==null&&(h.push(x),b={...y,span:x.span})}this.blockStack.pop();let m=c[p];l[m]!==void 0?this.report("KL3007",`Duplicate ${p} variant in CLASS "${r}": keeping the first`,f.span):l[m]={props:h,span:q(f.span,b.span)},s=b;continue}let u=this.parsePropLine();u!==null&&(o.push(u),s={...d,span:u.span})}return this.blockStack.pop(),{kind:"Class",name:r,...a!==void 0?{extends:a}:{},props:o,variants:l,span:q(e.span,s.span),nameSpan:i}}parseStyleRule(e){let n=this.advance();this.blockStack.push(`END ${e}`),this.expectEndOfLine(e,n);let{props:r,last:i}=this.parsePropBlockBody(e,n);return this.blockStack.pop(),{kind:"StyleRule",selector:e,props:r,span:q(n.span,i.span)}}parseBody(){let e=this.advance();this.blockStack.push("END BODY"),this.expectEndOfLine("BODY",e);let{children:n,last:r,closed:i}=this.parseChildren("BODY",e);return i||this.reportUnclosed("BODY","Unclosed BODY block: missing END BODY",e.span),this.blockStack.pop(),{kind:"Body",children:n,span:q(e.span,r.span)}}parseChildren(e,n){let r=[],i=n;for(;;){if(this.skipNewlines(),this.atEof)return{children:r,last:i,closed:!1};let a=this.peek(),s=this.wordOf(a);if(s==="END")return i=this.consumeEnd(e),{children:r,last:i,closed:!0};let o=s===null?null:this.parseBodyChild(s);o!==null?(r.push(o),i={...a,span:o.span}):(this.report("KL2001",`Expected a body command (H1, H2, H3, P, TEXT, ITEM, CODE, CELL, a container, IMAGE, LINK, BUTTON, INPUT, VIDEO, FORM, SLIDE, a plugin:NAME command or END), found ${_(a)}`,a.span),this.skipToNextLine())}}parseBodyChild(e){if(e.includes(":"))return this.parsePluginNode(e);if(Li.has(e))return this.parseLeaf(e);if(Ai.has(e))return this.parseContainer(e);if(e in yr)return this.parsePropBlock(e);if(e==="FORM")return this.parseForm();if(e==="DATATABLE"||e==="DATAFORM"||e==="DATASTATS")return this.parseDataView(e);if(e==="USE")return this.parseUse();if(e==="INCLUDE")return this.parseInclude();if(e==="SLOT")return this.parseSlot();if(e==="PAGES")return this.parsePages();if(e==="TABS")return this.parseTabs();if(e==="PLAYGROUND")return this.parsePlayground();if(e==="PRESET"){let n=this.advance();return this.report("KL3076","PRESET blocks belong inside PLAYGROUND \u2014 wrap this PRESET in a PLAYGROUND block",n.span),this.skipToNextLine(),this.parseChildren("PRESET",n),null}if(e==="ACCORDION")return this.parseAccordion();if(e==="MODAL")return this.parseModal();if(e==="COUNTDOWN")return this.parseCountdown();if(e==="OPENHOURS")return this.parseOpenHours();if(e==="EFFECT")return this.parseEffect();if(e==="CALL")return this.parseCall();if(e==="PAYBUTTON")return this.parsePayButton();if(e==="TAB"){let n=this.advance();return this.report("KL3048","TAB blocks belong inside TABS \u2014 wrap this TAB in a TABS block",n.span),this.skipToNextLine(),this.parseChildren("TAB",n),null}if(e==="FIELD"){let n=this.advance();return this.report("KL3031",'FIELD lines belong inside a DATA block \u2014 move this FIELD line into the DATA "table" block it describes',n.span),this.skipToNextLine(),null}if(e==="RECORD"){let n=this.advance();return this.report("KL3031",'RECORD blocks belong inside a DATA block \u2014 move this RECORD into the DATA "table" block it seeds',n.span),this.skipToNextLine(),this.parseChildren("RECORD",n),null}return null}parsePluginNode(e){let n=this.advance(),r=e.indexOf(":"),i=e.slice(0,r).toLowerCase(),a=e.slice(r+1),s=`${i}:${a}`,o=this.peek();if(o.kind==="String"){let l=this.advance(),c=this.expectEndOfLine(s,l);return{kind:"Plugin",name:s,text:K(l),props:[],children:[],span:q(n.span,c.span)}}if(o.kind==="Newline"||o.kind==="EOF"){if(this.registry?.get(s)?.kind==="leaf"){let f=this.expectEndOfLine(s,n);return{kind:"Plugin",name:s,text:null,props:[],children:[],span:q(n.span,f.span)}}this.expectEndOfLine(s,n),this.blockStack.push("END");let{props:c,children:d,last:p,closed:u}=this.parsePluginBlockBody(a,n);return u||this.reportUnclosed(s,`Unclosed ${s} block: missing END`,n.span),this.blockStack.pop(),{kind:"Plugin",name:s,text:null,props:c,children:d,span:q(n.span,p.span)}}return this.report("KL2001",`Expected a string or end of line after ${s}, found ${_(o)}`,o.span),this.skipToNextLine(),{kind:"Plugin",name:s,text:null,props:[],children:[],span:n.span}}parsePluginBlockBody(e,n){let r=[],i=[],a=n;for(;;){if(this.skipNewlines(),this.atEof)return{props:r,children:i,last:a,closed:!1};let s=this.peek();if(this.isWord(s,"END"))return a=this.consumeEnd(e),{props:r,children:i,last:a,closed:!0};let o=this.wordOf(s),l=o===null?null:this.parseBodyChild(o);if(l!==null){i.push(l),a={...s,span:l.span};continue}let c=this.parsePropLine();c!==null&&(r.push(c),a={...s,span:c.span})}}parseLeaf(e){let n=this.advance(),r=this.peek();if((e==="H1"||e==="H2"||e==="H3"||e==="P"||e==="TEXT"||e==="ITEM")&&r.kind==="Newline")return this.parseHeadingBlock(e,n);if(e==="CODE"&&r.kind==="Newline")return this.parseCodeBlock(n);if(r.kind!=="String")return this.report("KL2004",`Missing string after ${e}`,r.span,{description:`Add a quoted string after ${e}`,edits:[{line:n.span.endLine,column:n.span.endColumn,endLine:n.span.endLine,endColumn:n.span.endColumn,newText:' ""'}]}),this.skipToNextLine(),{kind:"Leaf",tag:e,text:"",span:n.span};let i=this.advance(),a=this.expectEndOfLine(e,i);return{kind:"Leaf",tag:e,text:K(i),span:q(n.span,a.span),textSpan:i.span}}parseHeadingBlock(e,n){this.blockStack.push(`END ${e}`),this.expectEndOfLine(e,n);let r="",i,a=!1,s=[],o=[],l=n,c=!1;for(;this.skipNewlines(),!this.atEof;){let d=this.peek();if(this.isWord(d,"END")){l=this.consumeEnd(e),c=!0;break}let p=this.wordOf(d);if(p==="TEXT"){let u=this.advance(),f=this.peek();if(f.kind!=="String"){this.report("KL2004",`Missing string after TEXT in ${e} block`,f.span),this.skipToNextLine();continue}this.advance(),a?this.report("KL3007",`Duplicate TEXT in ${e} block; the first occurrence wins`,u.span):(a=!0,r=K(f),i=f.span),l=this.expectEndOfLine(e,f);continue}if(p==="ACCENT"){let u=this.advance(),f=this.peek();if(f.kind!=="String"){this.report("KL2001",`Expected a quoted segment after ACCENT in ${e} block`,f.span),this.skipToNextLine();continue}this.advance();let h=this.peek();if(h.kind!=="String"){this.report("KL2001",`Expected a quoted colour after the ACCENT segment in ${e} block`,h.span),this.skipToNextLine();continue}this.advance();let b,m,y=h;for(;;){let x=this.peek(),g=this.wordOf(x);if(g!=="WEIGHT"&&g!=="LINK")break;this.advance();let T=this.peek();if(T.kind!=="String"){this.report("KL2001",`Expected a quoted value after ${g} in ${e} ACCENT`,T.span);break}this.advance(),g==="WEIGHT"?b=K(T):m=K(T),y=T}s.push({text:K(f),color:K(h),...b!==void 0?{weight:b}:{},...m!==void 0?{link:m}:{},span:q(u.span,y.span)}),l=this.expectEndOfLine(e,y);continue}if(p==="SIZE"||p==="WEIGHT"||p==="COLOR"||p==="ALIGN"||p==="MARGINTOP"||p==="MARGINBOTTOM"||p==="CLASS"||p==="FONT"){let u=this.advance(),f=this.peek();if(f.kind!=="String"){this.report("KL2001",`Expected a quoted value after ${p} in ${e} block`,f.span),this.skipToNextLine();continue}this.advance(),o.push({name:p,value:K(f),span:q(u.span,f.span),valueSpan:f.span}),l=this.expectEndOfLine(e,f);continue}this.report("KL2001",`Expected TEXT, ACCENT, a style override (SIZE/WEIGHT/COLOR/ALIGN/MARGINTOP/MARGINBOTTOM/CLASS/FONT) or END in ${e} block, found ${_(d)}`,d.span),this.skipToNextLine()}return c||this.reportUnclosed(e,`Unclosed ${e} block: missing END`,n.span),this.blockStack.pop(),a||this.report("KL2004",`Missing TEXT line in ${e} block`,n.span,{description:`Add a TEXT line inside the ${e} block`,edits:[{line:n.span.endLine+1,column:1,endLine:n.span.endLine+1,endColumn:1,newText:`    TEXT ""
`}]}),{kind:"Leaf",tag:e,text:r,...s.length>0?{accents:s}:{},...o.length>0?{props:o}:{},span:q(n.span,l.span),...i?{textSpan:i}:{}}}parseCodeBlock(e){this.blockStack.push("END CODE"),this.expectEndOfLine("CODE",e);let n="",r,i=!1,a,s=!1,o=[],l=e,c=!1;for(;this.skipNewlines(),!this.atEof;){let d=this.peek();if(this.isWord(d,"END")){l=this.consumeEnd("CODE"),c=!0;break}let p=this.wordOf(d);if(p==="TEXT"||p==="TITLE"){let u=this.advance(),f=this.peek();if(f.kind!=="String"){this.report("KL2004",`Missing string after ${p} in CODE block`,f.span),this.skipToNextLine();continue}this.advance(),p==="TEXT"?i?this.report("KL3007","Duplicate TEXT in CODE block; the first occurrence wins",u.span):(i=!0,n=K(f),r=f.span):a=K(f),l=this.expectEndOfLine("CODE",f);continue}if(p==="HIGHLIGHT"){this.advance();let u=this.peek();u.kind==="Boolean"?(this.advance(),s=K(u).toUpperCase()==="TRUE",l=this.expectEndOfLine("CODE",u)):(this.report("KL2001","Expected TRUE or FALSE after HIGHLIGHT in CODE block",u.span),this.skipToNextLine());continue}if(p==="CLASS"||p==="SIZE"||p==="PADDING"||p==="COLOR"||p==="BACKGROUND"||p==="RADIUS"||p==="LINEHEIGHT"||p==="FONT"||p==="MARGINTOP"||p==="MARGINBOTTOM"){let u=this.advance(),f=this.peek();if(f.kind!=="String"){this.report("KL2001",`Expected a quoted value after ${p} in CODE block`,f.span),this.skipToNextLine();continue}this.advance(),o.push({name:p,value:K(f),span:q(u.span,f.span),valueSpan:f.span}),l=this.expectEndOfLine("CODE",f);continue}this.report("KL2001",`Expected TEXT, TITLE, HIGHLIGHT, a style override (CLASS/SIZE/PADDING/COLOR/BACKGROUND/RADIUS/LINEHEIGHT/FONT/MARGINTOP/MARGINBOTTOM) or END in CODE block, found ${_(d)}`,d.span),this.skipToNextLine()}return c||this.reportUnclosed("CODE","Unclosed CODE block: missing END",e.span),this.blockStack.pop(),i||this.report("KL2004","Missing TEXT line in CODE block",e.span,{description:"Add a TEXT line inside the CODE block",edits:[{line:e.span.endLine+1,column:1,endLine:e.span.endLine+1,endColumn:1,newText:`    TEXT ""
`}]}),{kind:"Leaf",tag:"CODE",text:n,...o.length>0?{props:o}:{},...a!==void 0?{codeTitle:a}:{},...s?{highlight:!0}:{},span:q(e.span,l.span),...r?{textSpan:r}:{}}}parseContainer(e){let n=this.advance();this.blockStack.push(`END ${e}`),this.expectEndOfLine(e,n);let r=[];for(;;){this.skipNewlines();let o=this.peek(),l=this.wordOf(o);if(l===null||!Ti.has(l))break;let c=this.tokens[this.pos+1];if(c===void 0||c.kind!=="String"&&c.kind!=="Boolean")break;let d=this.parsePropLine();if(d===null)break;r.push(d)}let{children:i,last:a,closed:s}=this.parseChildren(e,n);return s||this.reportUnclosed(e,`Unclosed ${e} block: missing END`,n.span),this.blockStack.pop(),{kind:"Container",tag:e,props:r,children:i,span:q(n.span,a.span)}}parseInclude(){let e=this.advance(),n="",r,i=e,a=this.peek();return a.kind==="String"?(this.advance(),n=K(a),r=a.span,i=a):(this.report("KL2001",`Expected a quoted partial path after INCLUDE, found ${_(a)}`,a.span),this.skipToNextLine()),n!==""&&(i=this.expectEndOfLine("INCLUDE",i)),{kind:"Include",path:n,span:q(e.span,i.span),...r?{pathSpan:r}:{}}}parseSlot(){let e=this.advance(),n="content",r=e,i=this.peek();return i.kind==="String"&&(this.advance(),n=K(i),r=i),r=this.expectEndOfLine("SLOT",r),{kind:"Slot",name:n,span:q(e.span,r.span)}}parsePages(){let e=this.advance(),n=this.expectEndOfLine("PAGES",e);return{kind:"Pages",span:q(e.span,n.span)}}parsePreludeProps(e){let n=[];for(;;){this.skipNewlines();let r=this.peek(),i=this.wordOf(r);if(i===null||!e.has(i))break;let a=this.tokens[this.pos+1];if(a===void 0||a.kind!=="String"&&a.kind!=="Boolean")break;let s=this.parsePropLine();if(s===null)break;n.push(s)}return n}parseTabs(){let e=this.advance();this.blockStack.push("END TABS"),this.expectEndOfLine("TABS",e);let n=this.parsePreludeProps(new Set(["ID","ACTIVE","CLASS"])),r=[],i=e,a=!1;for(;this.skipNewlines(),!this.atEof;){let s=this.peek(),o=this.wordOf(s);if(o==="END"){i=this.consumeEnd("TABS"),a=!0;break}if(o==="TAB"){let l=this.parseTab();r.push(l),i={...s,span:l.span};continue}this.report("KL3048",'TABS holds TAB blocks only \u2014 wrap this content in a TAB "Label" block',s.span),this.skipToNextLine()}return a||this.reportUnclosed("TABS","Unclosed TABS block: missing END",e.span),this.blockStack.pop(),{kind:"Tabs",props:n,tabs:r,span:q(e.span,i.span)}}parsePlayground(){let e=this.advance();this.blockStack.push("END PLAYGROUND"),this.expectEndOfLine("PLAYGROUND",e);let n=this.parsePreludeProps(new Set(["COMPILER","HEIGHT","CLASS","ID"])),r=[],i=e,a=!1;for(;this.skipNewlines(),!this.atEof;){let s=this.peek(),o=this.wordOf(s);if(o==="END"){i=this.consumeEnd("PLAYGROUND"),a=!0;break}if(o==="PRESET"){let l=this.parsePreset();r.push(l),i={...s,span:l.span};continue}this.report("KL3076",'PLAYGROUND holds PRESET blocks only \u2014 wrap this content in a PRESET "Label" block',s.span),this.skipToNextLine()}return a||this.reportUnclosed("PLAYGROUND","Unclosed PLAYGROUND block: missing END",e.span),this.blockStack.pop(),{kind:"Playground",props:n,presets:r,span:q(e.span,i.span)}}parsePreset(){let e=this.advance(),n="",r,i=e,a=this.peek();a.kind==="String"?(this.advance(),n=K(a),r=a.span,i=a):this.report("KL3076",`Expected a quoted preset label after PRESET, found ${_(a)}`,a.span,{description:'Add a label: PRESET "Hello page"',edits:[{line:a.span.line,column:a.span.column,endLine:a.span.line,endColumn:a.span.column,newText:'"Hello page" '}]}),this.expectEndOfLine("PRESET",e);let{children:s,last:o,closed:l}=this.parseChildren("PRESET",e);l||this.reportUnclosed("PRESET","Unclosed PRESET block: missing END",e.span);let c="";for(let d of s)if(d.kind==="Leaf"&&d.tag==="CODE"){let p=d.props?.find(f=>f.name.toUpperCase()==="TEXT"),u=p&&typeof p.value=="string"?p.value:d.text;c=c===""?u:`${c}
${u}`}else this.report("KL3076","PRESET holds one CODE block with Kelik source \u2014 move this content outside the PRESET",d.span);return{kind:"Preset",label:n,code:c,span:q(e.span,o.span),labelSpan:r}}parseTab(){let e=this.advance(),n="",r,i=e,a=this.peek();a.kind==="String"?(this.advance(),n=K(a),r=a.span,i=a):this.report("KL3048",`Expected a quoted tab label after TAB, found ${_(a)}`,a.span,{description:'Add a label: TAB "Overview"',edits:[{line:e.span.endLine,column:e.span.endColumn,endLine:e.span.endLine,endColumn:e.span.endColumn,newText:' "Tab"'}]}),n!==""&&(i=this.expectEndOfLine("TAB",i)),this.blockStack.push("END TAB");let{children:s,last:o,closed:l}=this.parseChildren("TAB",e);return l||this.reportUnclosed("TAB","Unclosed TAB block: missing END",e.span),this.blockStack.pop(),{kind:"Tab",label:n,children:s,span:q(e.span,(l?o:i).span),...r?{labelSpan:r}:{}}}parseAccordion(){let e=this.advance();this.blockStack.push("END ACCORDION"),this.expectEndOfLine("ACCORDION",e);let n=this.parsePreludeProps(new Set(["ID","MULTI","OPEN","CLASS"])),r=[],i=e,a=!1;for(;this.skipNewlines(),!this.atEof;){let s=this.peek(),o=this.wordOf(s);if(o==="END"){i=this.consumeEnd("ACCORDION"),a=!0;break}if(o==="ITEM"){let l=this.parseAccordionItem();r.push(l),i={...s,span:l.span};continue}this.report("KL3048",'ACCORDION holds ITEM blocks only \u2014 wrap this content in an ITEM "Title" block',s.span),this.skipToNextLine()}return a||this.reportUnclosed("ACCORDION","Unclosed ACCORDION block: missing END",e.span),this.blockStack.pop(),{kind:"Accordion",props:n,items:r,span:q(e.span,i.span)}}parseAccordionItem(){let e=this.advance(),n="",r,i=e,a=this.peek();a.kind==="String"?(this.advance(),n=K(a),r=a.span,i=a):this.report("KL3048",`Expected a quoted item title after ITEM, found ${_(a)}`,a.span,{description:'Add a title: ITEM "Question"',edits:[{line:e.span.endLine,column:e.span.endColumn,endLine:e.span.endLine,endColumn:e.span.endColumn,newText:' "Item"'}]}),n!==""&&(i=this.expectEndOfLine("ITEM",i)),this.blockStack.push("END ITEM");let{children:s,last:o,closed:l}=this.parseChildren("ITEM",e);return l||this.reportUnclosed("ITEM","Unclosed ITEM block: missing END",e.span),this.blockStack.pop(),{kind:"AccordionItem",title:n,children:s,span:q(e.span,(l?o:i).span),...r?{titleSpan:r}:{}}}parseModal(){let e=this.advance(),n="",r,i=e,a=this.peek();a.kind==="String"?(this.advance(),n=K(a),r=a.span,i=a):this.report("KL3048",`Expected a quoted modal id after MODAL, found ${_(a)}`,a.span,{description:'Name the modal: MODAL "book" \u2014 buttons open it with ONCLICK "OPEN book"',edits:[{line:e.span.endLine,column:e.span.endColumn,endLine:e.span.endLine,endColumn:e.span.endColumn,newText:' "dialog"'}]}),n!==""&&(i=this.expectEndOfLine("MODAL",i)),this.blockStack.push("END MODAL");let s=this.parsePreludeProps(new Set([...Ti,"TITLE","CLOSE"])),{children:o,last:l,closed:c}=this.parseChildren("MODAL",e);return c||this.reportUnclosed("MODAL","Unclosed MODAL block: missing END",e.span),this.blockStack.pop(),{kind:"Modal",id:n,props:s,children:o,span:q(e.span,(c?l:i).span),...r?{idSpan:r}:{}}}parseCountdown(){let e=this.advance(),n="",r,i=e,a=this.peek();a.kind==="String"?(this.advance(),n=K(a),r=a.span,i=a):this.report("KL3048",`Expected a quoted ISO date after COUNTDOWN, found ${_(a)}`,a.span,{description:'Add a target: COUNTDOWN "2027-01-01T09:00"',edits:[{line:e.span.endLine,column:e.span.endColumn,endLine:e.span.endLine,endColumn:e.span.endColumn,newText:' "2027-01-01"'}]}),n!==""&&(i=this.expectEndOfLine("COUNTDOWN",i));let s=[],o=this.pos;this.skipNewlines();let l=this.wordOf(this.peek());if(l==="LABEL"||l==="DONE"){this.blockStack.push("END COUNTDOWN");let c=this.parsePropBlockBody("COUNTDOWN",e);this.blockStack.pop(),s=c.props,i={...e,span:c.last.span}}else this.pos=o;return{kind:"Countdown",target:n,props:s,span:q(e.span,i.span),...r?{targetSpan:r}:{}}}parseOpenHours(){let e=this.advance();this.blockStack.push("END OPENHOURS"),this.expectEndOfLine("OPENHOURS",e);let{props:n,last:r}=this.parsePropBlockBody("OPENHOURS",e);return this.blockStack.pop(),{kind:"OpenHours",props:n,span:q(e.span,r.span)}}parseEffect(){let e=this.advance(),n="",r,i=e,a=this.peek(),s=this.wordOf(a);if(s!==null)this.advance(),n=s,r=a.span,i=a;else return this.report("KL2001",`Expected an effect kind after EFFECT (PARTICLES, REVEAL, PARALLAX or GRADIENT), found ${_(a)}`,a.span,{description:"Name the effect: EFFECT PARTICLES",edits:[{line:e.span.endLine,column:e.span.endColumn,endLine:e.span.endLine,endColumn:e.span.endColumn,newText:" PARTICLES"}]}),this.skipToNextLine(),{kind:"Effect",effect:"",props:[],span:e.span};let o=[];for(;;){let l=this.peek();if(l.kind==="Newline"||l.kind==="EOF")break;let c=this.wordOf(l);if(c===null){this.report("KL2001",`Expected an EFFECT option (e.g. COUNT "90") or end of line, found ${_(l)}`,l.span),this.skipToNextLine();break}let d=this.advance();i=d;let p=this.peek();if(p.kind==="String")this.advance(),o.push({name:c,value:K(p),span:q(d.span,p.span),valueSpan:p.span}),i=p;else if(p.kind==="Boolean")this.advance(),o.push({name:c,value:nn(p),span:q(d.span,p.span),valueSpan:p.span}),i=p;else if(c==="RELAXED")o.push({name:c,value:"",span:d.span,valueSpan:d.span});else{let u=this.wordOf(p);u!==null&&!new Set(["COUNT","COLOR","SPEED","LINKED","RELAXED","STAGGER","DEPTH","FROM","TO","ANGLE"]).has(u)?(this.advance(),o.push({name:c,value:K(p),span:q(d.span,p.span),valueSpan:p.span}),i=p):o.push({name:c,value:!0,span:d.span,valueSpan:d.span})}}return i=this.expectEndOfLine("EFFECT",i),{kind:"Effect",effect:n,props:o,span:q(e.span,i.span),...r?{effectSpan:r}:{}}}parseFont(){let e=this.advance(),n="",r,i=e,a=this.peek();a.kind==="String"?(this.advance(),n=K(a),r=a.span,i=a):this.report("KL3055",`Expected a quoted font family after FONT, found ${_(a)}`,a.span,{description:'Name the font: FONT "Inter"',edits:[{line:e.span.endLine,column:e.span.endColumn,endLine:e.span.endLine,endColumn:e.span.endColumn,newText:' "Inter"'}]}),n!==""&&(i=this.expectEndOfLine("FONT",i)),this.blockStack.push("END FONT");let{props:s,last:o}=this.parsePropBlockBody("FONT",e);return this.blockStack.pop(),{kind:"Font",family:n,props:s,span:q(e.span,o.span),...r?{familySpan:r}:{}}}parseForm(){let e=this.advance(),n=e,r=null;this.peek().kind==="String"&&(n=this.advance(),r=K(n)),n=this.expectEndOfLine("FORM",n),this.blockStack.push("END FORM");let i=[];for(;;){this.skipNewlines();let l=this.peek(),c=this.wordOf(l);if(c===null||!(Ti.has(c)||To.has(c)))break;let d=this.tokens[this.pos+1];if(d===void 0||d.kind!=="String"&&d.kind!=="Boolean")break;let p=this.parsePropLine();if(p===null)break;i.push(p)}let{children:a,last:s,closed:o}=this.parseChildren("FORM",e);return o||this.reportUnclosed("FORM","Unclosed FORM block: missing END",e.span),this.blockStack.pop(),{kind:"Form",title:r,...i.length>0?{props:i}:{},children:a,span:q(e.span,(o?s:n).span)}}parsePropBlock(e){let n=yr[e],r=this.advance();if(e==="BUTTON"&&this.peek().kind==="String"){let s=this.advance(),o=this.expectEndOfLine("BUTTON",s);if(this.isWord(this.peek(),"ACTION")||this.isWord(this.peek(),"ONCLICK")||this.isWord(this.peek(),"ON")){this.blockStack.push("END BUTTON");let l=this.parsePropBlockBody(e,r);return this.blockStack.pop(),{kind:n,props:l.props,text:K(s),span:q(r.span,l.last.span),textSpan:s.span}}return{kind:n,props:[],text:K(s),span:q(r.span,o.span),textSpan:s.span}}this.blockStack.push(`END ${e}`),this.expectEndOfLine(e,r);let{props:i,last:a}=this.parsePropBlockBody(e,r);return this.blockStack.pop(),{kind:n,props:i,text:null,span:q(r.span,a.span)}}parseScript(){let e=this.advance();this.blockStack.push("END SCRIPT");let n=this.expectEndOfLine("SCRIPT",e),r=[];for(;;){if(this.atEof){this.reportUnclosed("SCRIPT","Unclosed SCRIPT block: missing END SCRIPT",e.span);break}if(this.isWord(this.peek(),"END")){n=this.consumeEnd("SCRIPT");break}let i=[];for(;!this.atEof&&this.peek().kind!=="Newline";){let a=this.advance();i.push(a.kind==="Boolean"?nn(a)?"TRUE":"FALSE":K(a)),n=a}this.peek().kind==="Newline"&&this.advance(),r.push(i.join(" "))}return this.blockStack.pop(),{kind:"Script",lines:r,span:q(e.span,n.span)}}};function Lo(t){let e=t.split(/\r?\n/).slice(0,5);for(let n=0;n<e.length;n+=1){let r=/\/\/\s*(?:kelik|zarvik):\s*(\d+\.\d+)/i.exec(e[n]);if(r!==null)return{version:r[1],span:Ie(n+1,r.index+1,r[0].length)}}return null}function gs(t,e){try{let{tokens:n,diagnostics:r}=br(t),i=Lo(t),a=new Un(n,r,e,i?.version??null),s=a.parseProgram(),o=a.diagnostics;if(i!==null&&i.version!==He){let[l,c]=i.version.split(".").map(Number),[d,p]=He.split(".").map(Number);if(l!==d||(c??0)>(p??0)){let u=l===1&&(d??0)>1?'; 1.x files still compile, but the default target is now "html" \u2014 add TARGET "canvas" to HEAD to keep canvas output (run kelik migrate for details)':l===2&&(d??0)>2?"; 2.x files still compile, but spec 3.0 renders BACKGROUND bands full-bleed and defaults the content column to 860px \u2014 nest a band in a DIV for the old inset look, or set STYLE WIDTH to change the column (run kelik migrate for details)":"";o.push(me("KL3016",`File targets spec ${i.version}; compiler implements ${He}${u}`,i.span))}}return{ast:s,diagnostics:o}}catch(n){let r=n instanceof Error?n.message:String(n);return{ast:null,diagnostics:[Q("KL2001",`Internal parser failure: ${r}`,Ie(1,1))]}}}function bs(t,e){try{let{tokens:n,diagnostics:r}=br(t),i=new Un(n,r,e,null);return{layout:i.parseLayoutProgram(),diagnostics:i.diagnostics}}catch(n){let r=n instanceof Error?n.message:String(n);return{layout:null,diagnostics:[Q("KL3039",`Internal layout parser failure: ${r}`,Ie(1,1))]}}}function ys(t,e){try{let{tokens:n,diagnostics:r}=br(t),i=new Un(n,r,e,null);return{children:i.parseFragmentChildren(),diagnostics:i.diagnostics}}catch(n){let r=n instanceof Error?n.message:String(n);return{children:[],diagnostics:[Q("KL3038",`Internal partial parser failure: ${r}`,Ie(1,1))]}}}function Ao(t,e){let n=t.length+1,r=e.length+1,i=Array.from({length:r},(a,s)=>s);for(let a=1;a<n;a+=1){let s=[a];for(let o=1;o<r;o+=1){let l=t.charAt(a-1)===e.charAt(o-1)?0:1;s.push(Math.min(i[o]+1,s[o-1]+1,i[o-1]+l))}i=s}return i[r-1]}function ne(t,e,n=3){let r=t.trim().toUpperCase(),i=null,a=Number.POSITIVE_INFINITY;for(let s of e){let o=Ao(r,s.toUpperCase());o<a&&(a=o,i=s)}return i!==null&&a<=n?i:null}function w(t,e){return t.find(n=>n.name===e)}function se(t,e){for(let n of t)if(e(n),n.kind==="Container"||n.kind==="Form"||n.kind==="Plugin"||n.kind==="Modal"||n.kind==="Use")se(n.children,e);else if(n.kind==="Tabs")for(let r of n.tabs)se(r.children,e);else if(n.kind==="Accordion")for(let r of n.items)se(r.children,e)}function vs(t){return t.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;")}function Co(t){return vs(t).replace(/"/g,"&quot;").replace(/'/g,"&#39;")}function No(t,e){return t.find(n=>n.name===e)}var xs={escapeHtml:vs,escapeAttr:Co,getProp:No};function Oo(t){let e=t.trim();if(e==="")return null;let n=e.indexOf(":");if(n>=0){if(e.slice(0,n).toLowerCase()!=="plugin")return null;let i=e.slice(n+1).toUpperCase();return i===""?null:`plugin:${i}`}return`plugin:${e.toUpperCase()}`}var Io=/^[A-Za-z][A-Za-z0-9_-]*$/,Ro=/^[A-Za-z][A-Za-z0-9_]*$/,Po=/^[A-Za-z][A-Za-z0-9_]*$/,Do=new Set(["block","leaf","container"]);function ks(t=[]){let e=[],n=new Map,r=[],i=new Set,a=s=>{e.push(Q("KL3017",s,Ie(1,1)))};for(let s of t??[]){if(s===null||typeof s!="object"){a("Invalid plugin: expected an object with name, version and commands");continue}let o=typeof s.name=="string"?s.name:"";if(!Io.test(o)){a(`Invalid plugin name "${String(s.name)}": use letters, digits, "-" or "_", starting with a letter`);continue}if(typeof s.version!="string"||s.version.trim()===""){a(`Plugin "${o}" has no version: set a version string such as "1.0.0"`);continue}if(!Array.isArray(s.commands)){a(`Plugin "${o}" has no commands array`);continue}if(i.has(o.toLowerCase())){a(`Duplicate plugin name "${o}": plugin names must be unique`);continue}i.add(o.toLowerCase());for(let l of s.commands){let c=$o(l,o,a);if(c===null)continue;let d=`plugin:${c.name}`;if(n.has(d)){a(`Duplicate plugin command ${d}: already registered by an earlier plugin; the first registration wins`);continue}n.set(d,c),r.push(c)}}return{get(s){let o=Oo(s);return o===null?void 0:n.get(o)},list(){return[...r]},plugins:[...t??[]],diagnostics:e}}function $o(t,e,n){if(t===null||typeof t!="object")return n(`Plugin "${e}": invalid command entry (expected an object)`),null;let r=typeof t.name=="string"?t.name:"";if(!Ro.test(r))return n(`Plugin "${e}": invalid command name "${String(t.name)}": use uppercase letters, digits and underscores, starting with a letter`),null;let i=r.toUpperCase(),a=`plugin:${i}`;if(!Do.has(t.kind))return n(`Plugin "${e}": command ${a} has invalid kind "${String(t.kind)}": expected "block", "leaf" or "container"`),null;if(typeof t.renderHtml!="function"||typeof t.renderCanvas!="function")return n(`Plugin "${e}": command ${a} must provide renderHtml() and renderCanvas() functions`),null;if(t.check!==void 0&&typeof t.check!="function")return n(`Plugin "${e}": command ${a} check must be a function when present`),null;if(!Array.isArray(t.props))return n(`Plugin "${e}": command ${a} props must be an array of PropSpec`),null;let s=[],o=new Set;for(let c of t.props){if(c===null||typeof c!="object"||typeof c.name!="string"){n(`Plugin "${e}": command ${a} has a prop spec without a name`);continue}if(!Po.test(c.name)){n(`Plugin "${e}": command ${a} has invalid prop name "${c.name}": use letters, digits and underscores, starting with a letter`);continue}let d=c.name.toUpperCase();if(c.type!=="string"&&c.type!=="boolean"){n(`Plugin "${e}": command ${a} prop ${d} has invalid type "${String(c.type)}": expected "string" or "boolean"`);continue}if(o.has(d)){n(`Plugin "${e}": command ${a} declares prop ${d} twice`);continue}o.add(d);let p={name:d,type:c.type,required:c.required===!0};Array.isArray(c.values)&&(p.values=c.values.filter(u=>typeof u=="string")),typeof c.description=="string"&&(p.description=c.description),s.push(p)}let l={name:i,kind:t.kind,props:s,renderHtml:t.renderHtml,renderCanvas:t.renderCanvas};return typeof t.description=="string"&&(l.description=t.description),typeof t.example=="string"&&(l.example=t.example),t.check!==void 0&&(l.check=t.check),l}var Bo=new Uint32Array([1116352408,1899447441,3049323471,3921009573,961987163,1508970993,2453635748,2870763221,3624381080,310598401,607225278,1426881987,1925078388,2162078206,2614888103,3248222580,3835390401,4022224774,264347078,604807628,770255983,1249150122,1555081692,1996064986,2554220882,2821834349,2952996808,3210313671,3336571891,3584528711,113926993,338241895,666307205,773529912,1294757372,1396182291,1695183700,1986661051,2177026350,2456956037,2730485921,2820302411,3259730800,3345764771,3516065817,3600352804,4094571909,275423344,430227734,506948616,659060556,883997877,958139571,1322822218,1537002063,1747873779,1955562222,2024104815,2227730452,2361852424,2428436474,2756734187,3204031479,3329325298]);function st(t,e){return t>>>e|t<<32-e}function Uo(t){let e=new Uint32Array([1779033703,3144134277,1013904242,2773480762,1359893119,2600822924,528734635,1541459225]),n=t.length*8,r=new Uint8Array(t.length+9+63>>6<<6);r.set(t),r[t.length]=128;let i=new DataView(r.buffer);i.setUint32(r.length-4,n>>>0),i.setUint32(r.length-8,Math.floor(n/4294967296));let a=new Uint32Array(64);for(let s=0;s<r.length;s+=64){for(let b=0;b<16;b++)a[b]=i.getUint32(s+b*4);for(let b=16;b<64;b++){let m=st(a[b-15],7)^st(a[b-15],18)^a[b-15]>>>3,y=st(a[b-2],17)^st(a[b-2],19)^a[b-2]>>>10;a[b]=a[b-16]+m+a[b-7]+y>>>0}let[o,l,c,d,p,u,f,h]=[e[0],e[1],e[2],e[3],e[4],e[5],e[6],e[7]];for(let b=0;b<64;b++){let m=st(p,6)^st(p,11)^st(p,25),y=p&u^~p&f,x=h+m+y+Bo[b]+a[b]>>>0,g=st(o,2)^st(o,13)^st(o,22),T=o&l^o&c^l&c,L=g+T>>>0;h=f,f=u,u=p,p=d+x>>>0,d=c,c=l,l=o,o=x+L>>>0}e[0]=e[0]+o>>>0,e[1]=e[1]+l>>>0,e[2]=e[2]+c>>>0,e[3]=e[3]+d>>>0,e[4]=e[4]+p>>>0,e[5]=e[5]+u>>>0,e[6]=e[6]+f>>>0,e[7]=e[7]+h>>>0}return[...e].map(s=>s.toString(16).padStart(8,"0")).join("")}var Ci=class{constructor(){ye(this,"chunks",[])}update(e,n){return typeof e=="string"?this.chunks.push(new TextEncoder().encode(e)):this.chunks.push(e),this}digest(e){if(e!=="hex")throw new Error("browser crypto shim: only hex digest is supported");let n=this.chunks.reduce((a,s)=>a+s.length,0),r=new Uint8Array(n),i=0;for(let a of this.chunks)r.set(a,i),i+=a.length;return Uo(r)}};function Ss(t){if(t!=="sha256")throw new Error(`browser crypto shim: unsupported algorithm ${t}`);return new Ci}var Rp=globalThis.crypto;var Mo=new TextEncoder;function be(t){return Mo.encode(t).length}function xr(t){return Ss("sha256").update(t,"utf8").digest("hex")}function Ni(t){return fr(t).length}function ge(t){return t===null||typeof t!="object"?JSON.stringify(t)??"null":Array.isArray(t)?`[${t.map(ge).join(",")}]`:`{${Object.entries(t).filter(([,n])=>n!==void 0).sort(([n],[r])=>n<r?-1:n>r?1:0).map(([n,r])=>`${JSON.stringify(n)}:${ge(r)}`).join(",")}}`}function Oi(t){let e=/^\s*(\d+(?:\.\d+)?)\s*(B|KB|MB|KIB|MIB)?\s*$/i.exec(t);if(e===null)return null;let n=Number(e[1]);if(!Number.isFinite(n)||n<=0)return null;let r=(e[2]??"B").toUpperCase(),i=r==="KB"?1e3:r==="MB"?1e3*1e3:r==="KIB"?1024:r==="MIB"?1024*1024:1;return Math.round(n*i)}function ft(t){return`${t.toLocaleString("en-US")} bytes`}function Fo(t){return t<1e3?`${t} B`:t<1e3*1e3?`${(t/1e3).toFixed(1)} KB`:`${(t/(1e3*1e3)).toFixed(1)} MB`}function an(t){let e=t.page?.head?w(t.page.head.props,"BUDGET"):void 0;return e===void 0||typeof e.value!="string"?null:Oi(e.value)}function Ii(t){let e=/^\s*(\d+)\s*$/.exec(t);if(e===null)return null;let n=Number(e[1]);return Number.isSafeInteger(n)?n:null}function on(t){let e=t.page?.head?w(t.page.head.props,"REQUESTS"):void 0;return e===void 0||typeof e.value!="string"?null:Ii(e.value)}function ln(t){let e=t.page?.head;if(!e)return{};let n=a=>{let s=w(e.props,a);if(s===void 0||s.relaxed===void 0)return;let o=s.relaxed.trim();return o===""?void 0:o},r=n("BUDGET"),i=n("REQUESTS");return{...r!==void 0?{bytes:r}:{},...i!==void 0?{requests:i}:{}}}function kr(t){let e=t.page?.head?w(t.page.head.props,"BADGE"):void 0;return e===void 0?!1:e.value===!0?!0:typeof e.value=="string"&&e.value.trim().toUpperCase()==="TRUE"}var ht="https://kelik.zee-developers.co.uk/commands.html";function rn(t){return`Built with Kelik \xB7 ${Fo(t)} \xB7 verified`}var As={aliceblue:"#f0f8ff",antiquewhite:"#faebd7",aqua:"#00ffff",aquamarine:"#7fffd4",azure:"#f0ffff",beige:"#f5f5dc",bisque:"#ffe4c4",black:"#000000",blanchedalmond:"#ffebcd",blue:"#0000ff",blueviolet:"#8a2be2",brown:"#a52a2a",burlywood:"#deb887",cadetblue:"#5f9ea0",chartreuse:"#7fff00",chocolate:"#d2691e",coral:"#ff7f50",cornflowerblue:"#6495ed",cornsilk:"#fff8dc",crimson:"#dc143c",cyan:"#00ffff",darkblue:"#00008b",darkcyan:"#008b8b",darkgoldenrod:"#b8860b",darkgray:"#a9a9a9",darkgreen:"#006400",darkgrey:"#a9a9a9",darkkhaki:"#bdb76b",darkmagenta:"#8b008b",darkolivegreen:"#556b2f",darkorange:"#ff8c00",darkorchid:"#9932cc",darkred:"#8b0000",darksalmon:"#e9967a",darkseagreen:"#8fbc8f",darkslateblue:"#483d8b",darkslategray:"#2f4f4f",darkslategrey:"#2f4f4f",darkturquoise:"#00ced1",darkviolet:"#9400d3",deeppink:"#ff1493",deepskyblue:"#00bfff",dimgray:"#696969",dimgrey:"#696969",dodgerblue:"#1e90ff",firebrick:"#b22222",floralwhite:"#fffaf0",forestgreen:"#228b22",fuchsia:"#ff00ff",gainsboro:"#dcdcdc",ghostwhite:"#f8f8ff",gold:"#ffd700",goldenrod:"#daa520",gray:"#808080",green:"#008000",greenyellow:"#adff2f",grey:"#808080",honeydew:"#f0fff0",hotpink:"#ff69b4",indianred:"#cd5c5c",indigo:"#4b0082",ivory:"#fffff0",khaki:"#f0e68c",lavender:"#e6e6fa",lavenderblush:"#fff0f5",lawngreen:"#7cfc00",lemonchiffon:"#fffacd",lightblue:"#add8e6",lightcoral:"#f08080",lightcyan:"#e0ffff",lightgoldenrodyellow:"#fafad2",lightgray:"#d3d3d3",lightgreen:"#90ee90",lightgrey:"#d3d3d3",lightpink:"#ffb6c1",lightsalmon:"#ffa07a",lightseagreen:"#20b2aa",lightskyblue:"#87cefa",lightslategray:"#778899",lightslategrey:"#778899",lightsteelblue:"#b0c4de",lightyellow:"#ffffe0",lime:"#00ff00",limegreen:"#32cd32",linen:"#faf0e6",magenta:"#ff00ff",maroon:"#800000",mediumaquamarine:"#66cdaa",mediumblue:"#0000cd",mediumorchid:"#ba55d3",mediumpurple:"#9370db",mediumseagreen:"#3cb371",mediumslateblue:"#7b68ee",mediumspringgreen:"#00fa9a",mediumturquoise:"#48d1cc",mediumvioletred:"#c71585",midnightblue:"#191970",mintcream:"#f5fffa",mistyrose:"#ffe4e1",moccasin:"#ffe4b5",navajowhite:"#ffdead",navy:"#000080",oldlace:"#fdf5e6",olive:"#808000",olivedrab:"#6b8e23",orange:"#ffa500",orangered:"#ff4500",orchid:"#da70d6",palegoldenrod:"#eee8aa",palegreen:"#98fb98",paleturquoise:"#afeeee",palevioletred:"#db7093",papayawhip:"#ffefd5",peachpuff:"#ffdab9",peru:"#cd853f",pink:"#ffc0cb",plum:"#dda0dd",powderblue:"#b0e0e6",purple:"#800080",rebeccapurple:"#663399",red:"#ff0000",rosybrown:"#bc8f8f",royalblue:"#4169e1",saddlebrown:"#8b4513",salmon:"#fa8072",sandybrown:"#f4a460",seagreen:"#2e8b57",seashell:"#fff5ee",sienna:"#a0522d",silver:"#c0c0c0",skyblue:"#87ceeb",slateblue:"#6a5acd",slategray:"#708090",slategrey:"#708090",snow:"#fffafa",springgreen:"#00ff7f",steelblue:"#4682b4",tan:"#d2b48c",teal:"#008080",thistle:"#d8bfd8",tomato:"#ff6347",turquoise:"#40e0d0",violet:"#ee82ee",wheat:"#f5deb3",white:"#ffffff",whitesmoke:"#f5f5f5",yellow:"#ffff00",yellowgreen:"#9acd32",transparent:"#00000000"},Sr=Object.keys(As).sort();function Es(t){let e=t.slice(1);return/^[0-9a-f]{3}$/i.test(e)?{r:parseInt(e[0]+e[0],16),g:parseInt(e[1]+e[1],16),b:parseInt(e[2]+e[2],16),a:1}:/^[0-9a-f]{4}$/i.test(e)?{r:parseInt(e[0]+e[0],16),g:parseInt(e[1]+e[1],16),b:parseInt(e[2]+e[2],16),a:parseInt(e[3]+e[3],16)/255}:/^[0-9a-f]{6}$/i.test(e)?{r:parseInt(e.slice(0,2),16),g:parseInt(e.slice(2,4),16),b:parseInt(e.slice(4,6),16),a:1}:/^[0-9a-f]{8}$/i.test(e)?{r:parseInt(e.slice(0,2),16),g:parseInt(e.slice(2,4),16),b:parseInt(e.slice(4,6),16),a:parseInt(e.slice(6,8),16)/255}:null}function Ko(t,e,n,r){let i=(t%360+360)%360/360,a=Math.min(100,Math.max(0,e))/100,s=Math.min(100,Math.max(0,n))/100,o=s<.5?s*(1+a):s+a-s*a,l=2*s-o,c=d=>{let p=d;return p<0&&(p+=1),p>1&&(p-=1),p<1/6?l+(o-l)*6*p:p<1/2?o:p<2/3?l+(o-l)*(2/3-p)*6:l};return{r:Math.round(c(i+1/3)*255),g:Math.round(c(i)*255),b:Math.round(c(i-1/3)*255),a:r}}function ot(t){if(t===void 0)return null;let e=t.trim().toLowerCase();if(e==="")return null;if(e.startsWith("#"))return Es(e);let n=As[e];if(n!==void 0)return Es(n);let r=/^(rgba?|hsla?)\(([^)]*)\)$/.exec(e);if(r===null)return null;let i=r[2].split(/[\s,/]+/).filter(c=>c!=="");if(i.length<3)return null;let a=i.length>=4?Number(i[3].replace("%",""))/(i[3].endsWith("%")?100:1):1;if(!Number.isFinite(a))return null;if(r[1].startsWith("rgb")){let c=f=>{let h=Number(f.replace("%",""));return f.endsWith("%")?Math.round(h/100*255):Math.round(h)},[d,p,u]=[c(i[0]),c(i[1]),c(i[2])];return[d,p,u].some(f=>!Number.isFinite(f))?null:{r:d,g:p,b:u,a:Math.min(1,Math.max(0,a))}}let s=Number(i[0].replace("deg","")),o=Number(i[1].replace("%","")),l=Number(i[2].replace("%",""));return[s,o,l].some(c=>!Number.isFinite(c))?null:Ko(s,o,l,Math.min(1,Math.max(0,a)))}function lt(t){let e=n=>Math.min(255,Math.max(0,Math.round(n))).toString(16).padStart(2,"0");return`#${e(t.r)}${e(t.g)}${e(t.b)}`}function ws(t){let e=n=>{let r=n/255;return r<=.03928?r/12.92:Math.pow((r+.055)/1.055,2.4)};return .2126*e(t.r)+.7152*e(t.g)+.0722*e(t.b)}function vr(t,e){return t.a>=1?t:{r:t.r*t.a+e.r*(1-t.a),g:t.g*t.a+e.g*(1-t.a),b:t.b*t.a+e.b*(1-t.a),a:1}}function Le(t,e){let n=ot(t),r=ot(e);if(n===null||r===null)return null;let i=r.a<1?vr(r,{r:255,g:255,b:255,a:1}):r,a=vr(n,i),s=ws(a),o=ws(i),l=(Math.max(s,o)+.05)/(Math.min(s,o)+.05);return Math.round(l*100)/100}function Te(t,e,n){let r=ot(e),i=ot(n),a=Le(e,n),s=r!==null&&i!==null?lt(vr(r,i.a<1?vr(i,{r:255,g:255,b:255,a:1}):i)):e.trim().toLowerCase(),o=i!==null?lt(i):n.trim().toLowerCase();return[t,s,o,a,a===null?null:a>=4.5]}function Er(t,e){let n=[Te("text",t.fg,t.bg)];return e.heading&&n.push(Te("heading",t.h1.c,t.bg)),e.link&&n.push(Te("link",t.link,t.bg)),e.button&&n.push(Te("button",t.btnFg,t.btnBg)),e.darkButton&&n.push(Te("button-dark","#ffffff",t.btnDark)),e.code&&n.push(Te("code",t.codeFg,t.codeBg)),e.headerBand&&n.push(Te("header",t.hdrFg,t.hdrBg)),e.footerBand&&t.ftrBg&&n.push(Te("footer",t.ftrFg??t.fg,t.ftrBg)),e.sidebar&&n.push(Te("sidebar",t.sbFg,t.sbBg)),n}function Cs(t){let e=new Map,n=0;for(;n<t.length;){let r=t.indexOf("{",n);if(r===-1)break;let i=t.slice(n,r).trim(),a=1,s=r+1;for(;s<t.length&&a>0;)t[s]==="{"?a+=1:t[s]==="}"&&(a-=1),s+=1;let o=t.slice(r+1,s-1);if(i!==""&&!i.startsWith("@")){let l=new Map;for(let c of o.split(";")){let d=c.indexOf(":");d!==-1&&l.set(c.slice(0,d).trim().toLowerCase(),c.slice(d+1).trim())}for(let c of i.split(",")){let d=c.trim(),p=e.get(d);if(p)for(let[u,f]of l)p.set(u,f);else e.set(d,new Map(l))}}n=s}return e}function wr(t,e){let n=Cs(t),r=(d,p)=>n.get(d)?.get(p),i=r("body","background")??r("body","background-color")??"#ffffff",a=r("body","color")??"#000000",s=[Te("text",a,i)];/<h[123][\s>]/.test(e)&&s.push(Te("heading",r("h1","color")??a,i)),/<a[\s>]/.test(e)&&s.push(Te("link",r("a","color")??r("nav a","color")??"#0000ee",i)),/<button[\s>]/.test(e)&&(s.push(Te("button",r("button","color")??"#000000",r("button","background")??"#efefef")),/class="[^"]*\bdark\b/.test(e)&&s.push(Te("button-dark",r("button.dark","color")??"#ffffff",r("button.dark","background")??"#282A35"))),/<pre[\s>]/.test(e)&&s.push(Te("code",r("pre","color")??a,r("pre","background")??"#ffffff"));let o=r("header","background");o!==void 0&&/<header[\s>]/.test(e)&&s.push(Te("header",r("header","color")??a,o));let l=r("footer","background"),c=r("footer a","color");if(l!==void 0&&c!==void 0&&/<footer(?![^>]*kelik-badge)[\s>]/.test(e)){let d=c.trim().toLowerCase()==="inherit"?r("footer","color")??a:c;s.push(Te("footer",d,l))}return/<aside[\s>]/.test(e)&&s.push(Te("sidebar",r("aside","color")??a,r("aside","background")??"#E7E9EB")),s}function Lt(t){return t.replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&#(\d+);/g,(e,n)=>String.fromCodePoint(Number(n))).replace(/&#x([0-9a-fA-F]+);/g,(e,n)=>String.fromCodePoint(parseInt(n,16))).replace(/&amp;/g,"&")}var Ho=new Set(["abbr","b","bdi","bdo","cite","code","data","dfn","em","i","kbd","mark","q","s","samp","small","strong","sub","sup","time","u","var","wbr"]),Go=new Set(["p","h1","h2","h3","h4","h5","h6","li","td","th","blockquote","figcaption","summary","dt","dd","caption"]);function At(t){let e=[],n=/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>|[^<]+/gi,r=[],i="",a=0,s=[],o=()=>{i!==""&&e.push(Lt(i)),i=""},l;for(;(l=n.exec(t))!==null;){let c=l[0];if(c.startsWith("<")){let d=/^<\s*(\/)?\s*([a-zA-Z][\w:-]*)/.exec(c),p=d?.[2]?.toLowerCase()??"",u=d?.[1]==="/",f=/\/\s*>$/.test(c)||["area","base","br","col","embed","hr","img","input","link","meta","source","track","wbr"].includes(p);if(r.length>0){if(u){let h=r.lastIndexOf(p);h>=0&&(r.length=h)}else!f&&p!==""&&r.push(p);continue}if(!u&&!f&&/\baria-hidden\s*=\s*(?:"true"|'true'|true\b)/i.test(c)){r.push(p);continue}if(/^<img[\s>]/i.test(c)){o();let h=/\balt="([^"]*)"/i.exec(c);h!==null&&e.push(Lt(h[1]));continue}if(p==="span"&&!u&&(c.includes("font-size:inherit")||/class="tk-/.test(c))){a++;continue}if(p==="span"&&u&&a>0){a--;continue}if(p==="br"){s.length>0?i+=" ":o();continue}if(Go.has(p)){if(o(),!u&&!f)s.push(p);else if(u){let h=s.lastIndexOf(p);h>=0&&(s.length=h)}continue}if(p==="a"&&s.length>0)continue;if(p==="br"){i+=" ";continue}Ho.has(p)||o();continue}r.length>0||(i+=c)}return o(),e}function qo(t){return t.map(e=>e.replace(/[“”‘’]/g,"").replace(/\s+/g," ").trim().replace(/^[—–-]\s+/,"")).filter(e=>e!=="").join(`
`)}function sn(t){return xr(qo(t))}function Tr(t){let e=[];for(let n of t.matchAll(/<h([123])[\s>]/gi))e.push(Number(n[1]));return e}function Ri(t){if(t.length===0)return!0;if(t[0]!==1)return!1;for(let e=1;e<t.length;e+=1)if(t[e]>t[e-1]+1)return!1;return!0}function Lr(t){let e=0,n=0;for(let r of t.matchAll(/<img\b[^>]*>/gi))e+=1,/\balt="/i.test(r[0])&&(n+=1);return[e,n,e===n]}function at(t,e){let n=new RegExp(`\\b${e}="([^"]*)"`,"i").exec(t);return n===null?void 0:Lt(n[1])}var Ns=new Set(["area","base","br","col","embed","hr","img","input","link","meta","source","track","wbr"]);function Ar(t){let e=new Set;for(let o of t.matchAll(/<label\b[^>]*\bfor="([^"]*)"/gi))e.add(Lt(o[1]));let n=0,r=0,i=[],a=/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/gi,s;for(;(s=a.exec(t))!==null;){let o=s[0],l=/^<\s*(\/)?\s*([a-zA-Z][\w:-]*)/.exec(o);if(l===null)continue;let c=l[2].toLowerCase();if(l[1]==="/"){let p=i.lastIndexOf(c);p>=0&&(i.length=p);continue}if(c==="input"||c==="select"||c==="textarea"){let p=(at(o,"type")??"").toLowerCase(),u=(at(o,"class")??"").split(/\s+/);if(!(p==="hidden"||at(o,"name")==="botcheck"||u.includes("k-tgl")||(at(o,"aria-hidden")??"").toLowerCase()==="true")){n+=1;let h=at(o,"id"),b=at(o,"aria-label"),m=at(o,"aria-labelledby");(b!==void 0&&b.trim()!==""||m!==void 0&&m.trim()!==""||h!==void 0&&e.has(h)||i.includes("label"))&&(r+=1)}}!Ns.has(c)&&!/\/\s*>$/.test(o)&&i.push(c)}return[n,r,n===r]}function Tt(t){if(t===void 0)return null;let e=t.trim().toLowerCase();if(e==="0")return 0;let n=/^clamp\(\s*([0-9.]+)(px|rem|em)/.exec(e);if(n!==null){let a=Number(n[1]);return n[2]==="px"?a:a*16}let r=/^(-?[0-9.]+)(px|rem|em|ch|vw|vh|%)$/.exec(e);if(r===null)return null;let i=Number(r[1]);if(!Number.isFinite(i))return null;switch(r[2]){case"px":return i;case"rem":case"em":case"ch":return i*16;case"vw":case"vh":return i/100*1280;default:return null}}function jo(t){let e=null,n=null,r=t.get("padding");if(r!==void 0){let s=r.trim().split(/\s+/).map(o=>Tt(o));if(s.length>=1&&s.length<=4&&s.every(o=>o!==null)){let[o,l,c]=s;e=o,n=s.length>=3?c:o}}let i=Tt(t.get("padding-top")),a=Tt(t.get("padding-bottom"));return i!==null&&(e=i),a!==null&&(n=a),(e??0)+(n??0)}function Wo(t){let e=i=>{if(i===void 0)return 0;let a=i.trim().toLowerCase();if(a==="0"||a==="none")return 0;let s=Tt(a);if(s!==null)return s;let o=/(-?[0-9.]+)px/.exec(a);return o===null?0:Number(o[1])},n=e(t.get("border-top-width")??t.get("border-top")??t.get("border-width")??t.get("border")),r=e(t.get("border-bottom-width")??t.get("border-bottom")??t.get("border-width")??t.get("border"));return(t.has("border-top")||t.has("border-top-width"))&&(n=e(t.get("border-top-width")??t.get("border-top"))),(t.has("border-bottom")||t.has("border-bottom-width"))&&(r=e(t.get("border-bottom-width")??t.get("border-bottom"))),n+r}function Yo(t){if(/[:[\]>+~*]/.test(t))return null;let e=t.split("."),n=e[0].toLowerCase(),r=e.slice(1).filter(i=>i!=="");return n===""&&r.length===0?null:{tag:n,classes:r}}function Ts(t,e){return t.tag!==""&&t.tag!==e.tag?!1:t.classes.every(n=>e.classes.includes(n))}function _o(t,e,n,r){let i=[],a=0;for(let[o,l]of t){a+=1;let c=o.trim().split(/\s+/).map(Yo);if(c.some(m=>m===null))continue;let d=c,p=d[d.length-1];if(!Ts(p,e))continue;let u=n.length-1,f=!0;for(let m=d.length-2;m>=0;m-=1){let y=d[m],x=!1;for(;u>=0;){if(Ts(y,n[u])){x=!0,u-=1;break}u-=1}if(!x){f=!1;break}}if(!f)continue;let h=d.reduce((m,y)=>m+y.classes.length,0),b=d.filter(m=>m.tag!=="").length;i.push({specificity:[h,b],order:a,decls:l})}i.sort((o,l)=>o.specificity[0]!==l.specificity[0]?o.specificity[0]-l.specificity[0]:o.specificity[1]!==l.specificity[1]?o.specificity[1]-l.specificity[1]:o.order-l.order);let s=new Map;for(let o of i)for(let[l,c]of o.decls)s.set(l,c);if(r!==void 0)for(let o of r.split(";")){let l=o.indexOf(":");l!==-1&&s.set(o.slice(0,l).trim().toLowerCase(),o.slice(l+1).trim())}return s}function Vo(t){let e=Tt(t.get("font-size"))??16,n=t.get("line-height"),r,i=Tt(n);if(i!==null)r=i;else{let u=n!==void 0&&/^[0-9.]+$/.test(n.trim())?Number(n.trim()):1.6;r=e*u}let a=(t.get("box-sizing")??"").toLowerCase(),s=jo(t),o=Wo(t),l=Tt(t.get("height")),c=Tt(t.get("min-height")),p=a==="border-box"?r:r+s+o;return l!==null&&(p=a==="border-box"?l:l+s+o),c!==null&&(p=Math.max(p,a==="border-box"?c:c+s+o)),p}var zo=new Set(["p","h1","h2","h3","h4","h5","h6","li","td","th","blockquote","figcaption","summary","dt","dd","caption"]),Xo=new Set(["car-dot","car-prev","car-next","k-modal-close"]);function Cr(t,e){let n=Cs(t),r=0,i=0,a=[],s=/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/gi,o;for(;(o=s.exec(e))!==null;){let l=o[0],c=/^<\s*(\/)?\s*([a-zA-Z][\w:-]*)/.exec(l);if(c===null)continue;let d=c[2].toLowerCase();if(c[1]==="/"){let x=a.map(g=>g.tag).lastIndexOf(d);x>=0&&(a.length=x);continue}let u=(at(l,"class")??"").split(/\s+/).filter(Boolean),f={tag:d,classes:u},h=a.some(x=>zo.has(x.tag)),b=a.some(x=>x.tag==="footer"&&x.classes.includes("kelik-badge")),m=u.some(x=>Xo.has(x)||x.startsWith("k-pg-"))||(at(l,"role")??"").toLowerCase()==="tab";if(d==="button"&&!m||d==="a"&&!h&&!b){r+=1;let x=_o(n,f,a,at(l,"style"));Vo(x)>=43.95&&(i+=1)}!Ns.has(d)&&!/\/\s*>$/.test(l)&&a.push(f)}return[r,i,r===i]}function Nr(t,e){let n=0,r=0,i=o=>{if(o===void 0)return 0;let l=/([0-9.]+)px/.exec(o);return l===null?0:Number(l[1])},a=(o,l)=>{let c=o.sz??e;if(o.pad||o.sz||o.ic||o.minw){let d=o.pad??[14,26,14,26],p=c*(o.lh??l)+d[0]+d[2]+2*i(o.bd);return o.minh!==void 0?Math.max(p,o.minh):p}return Math.max(48,e+30,o.minh??0)},s=(o,l,c)=>{for(let d of o){d.t==="btn"?(n+=1,a(d,1.6)>=43.95&&(r+=1)):d.t==="a"&&d.href!==ht&&(n+=1,(d.bg?a(d,1.6):l?e+4:c?44:48)>=43.95&&(r+=1));let p=l||d.k==="header",u=c||d.k==="sidebar";if(d.c&&s(d.c,p,u),d.ops&&s(d.ops,p,u),d.tabs)for(let f of d.tabs)s(f.c,p,u);if(d.items)for(let f of d.items)s(f.c,p,u)}};return s(t,!1,!1),[n,r,n===r]}function Pi(t,e,n,r,i){return[{name:"alt",ok:t[2]},{name:"headings",ok:e[1]},{name:"contrast",ok:n.every(a=>a[4]!==!1)},{name:"tap-targets",ok:r[2]},{name:"form-labels",ok:i[2]}]}function Jo(t){if(!t.every(e=>e.ok))return Object.fromEntries(t.map(e=>[e.name,e.ok]))}function Os(t){return["alt","headings","contrast","tap-targets","form-labels"].map(e=>({name:e,ok:t===void 0?!0:t[e]===!0}))}function Ft(t){let e=[];for(let n of t.matchAll(/<(?:img|video)\b[^>]*\bsrc="([^"]*)"/gi))e.push(Lt(n[1]));return e}function Or(t){return new Set(t.filter(e=>/^https?:\/\//i.test(e.trim()))).size}function Zo(t){return t.replace(/</g,"\\u003c").replace(/>/g,"\\u003e").replace(/&/g,"\\u0026")}function Qo(t){return t.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/'/g,"&#39;")}function cn(t){return`<!--kelik-proof:${Zo(t)}-->`}function dn(t){return`<meta name="kelik-proof" content='${Qo(t)}'>`}function el(t){return ge(t)}function tl(t){return ge({...t,bytes:0,gzip:0,build:"0".repeat(64)})}function nl(t,e){let n=tl(e);return t.replace(/<!--kelik-proof:[\s\S]*?-->/,()=>cn(n)).replace(/<meta name="kelik-proof" content='[^']*'>/,()=>dn(n))}function Di(t,e){return xr(nl(t,e))}function Ls(t){if(t===null)return null;try{let e=JSON.parse(t);return e===null||typeof e!="object"?null:e}catch{return null}}function Is(t){let e=/<!--kelik-proof:([\s\S]*?)-->/.exec(t),n=/<meta name="kelik-proof" content='([^']*)'>/.exec(t),r=e!==null?e[1]:null,i=n!==null?Lt(n[1]):null;return{fromComment:Ls(r),fromMeta:Ls(i),commentPayload:r,metaPayload:i}}function Ir(t){let e="",n=t.badge?rn(0):null,r=null,i=0,a=new Set;for(let s=0;s<300;s+=1){let o=t.build(n,e),l=be(o.doc),c=sn(o.visibleTokens),d=sn(o.mirrorTokens),p=Tr(o.a11yFragment),u=Lr(o.a11yFragment),f=[p,Ri(p)],h=Ar(o.a11yFragment),b=Or(o.resourceUrls),m={v:1,kelik:it,spec:He,target:t.target,bytes:l,gzip:Ni(o.doc),build:"0".repeat(64),visible:c,mirror:d,mirrorOk:c===d,requests:b,budget:t.budgetBytes===null?null:[t.budgetBytes,l+(o.assets?.bytes??0)<=t.budgetBytes],...t.requestBudgetLimit===null||t.requestBudgetLimit===void 0?{}:{requestBudget:[t.requestBudgetLimit,b<=t.requestBudgetLimit]},...t.budgetRelaxed?{budgetRelaxed:t.budgetRelaxed}:{},...t.requestBudgetRelaxed?{requestBudgetRelaxed:t.requestBudgetRelaxed}:{},badge:t.badge,...i>0?{pad:"0".repeat(i)}:{},a11y:{alt:u,headings:f,contrast:o.contrast,...o.tapTargets[0]===0?{}:{tapTargets:o.tapTargets},...h[0]===0?{}:{formLabels:h},...(()=>{let O=Jo(Pi(u,f,o.contrast,o.tapTargets,h));return O===void 0?{}:{checks:O}})()},...o.data?{data:o.data}:{},...o.forms?{forms:o.forms}:{},...o.integrations?{integrations:o.integrations}:{},...o.interactions?{interactions:o.interactions}:{},...o.effects?{effects:o.effects}:{},...o.assets?{assets:o.assets}:{}};m.build=Di(o.doc,m);let y=be(cn(e))+be(dn(e)),x={...o.parts,proof:y},g=Object.values(x).reduce((O,$)=>O+$,0);x.shell=(x.shell??0)+(l-g),r={doc:o.doc,proof:m,parts:x,proofBytes:y};let T=el(m),L=t.badge?rn(l):null;if(T===e&&L===n)return r;let C=`${m.bytes}|${m.gzip}|${i}|${L??""}`;a.has(C)?(i+=1,a.clear()):a.add(C),e=T,n=L}throw new Error("kelik: proof assembly did not converge")}var Rr=["PARTICLES","REVEAL","PARALLAX","GRADIENT"],rl=90,pn=160,$i=320,Pr={slow:.35,normal:.7,fast:1.4},Kt={particleColor:"#6E9BFF",particleSpeed:"normal",revealStagger:90,parallaxDepth:.3,gradientFrom:"#E8F0FE",gradientTo:"#F3E8FD",gradientAngle:135},Mn={PARTICLES:["COUNT","COLOR","SPEED","LINKED","RELAXED"],REVEAL:["STAGGER"],PARALLAX:["DEPTH"],GRADIENT:["FROM","TO","ANGLE"]},mt=new Set(["SECTION","HEADER","FOOTER","DIV"]);function il(t,e){let n=w(t,e);return n&&typeof n.value=="string"?n.value:void 0}function Rs(t){let e=t.trim();if(!/^\d+$/.test(e))return null;let n=Number(e);return Number.isSafeInteger(n)?n:null}function Ps(t,e,n){let r=t.trim();if(!/^-?\d+(\.\d+)?$/.test(r))return null;let i=Number(r);return Number.isFinite(i)&&i>=e&&i<=n?i:null}function Bi(t){let e=t.effect.trim().toUpperCase();if(!Rr.includes(e))return null;let n=e,r=[],i=new Set(Mn[n]),a=new Set;for(let c of t.props){let d=c.name.toUpperCase();if(!i.has(d)){r.push({issue:"unknown-option",prop:c,message:`EFFECT ${n} does not take a ${d} option (allowed: ${Mn[n].join(", ")})`});continue}if(a.has(d)){r.push({issue:"duplicate-option",prop:c,message:`EFFECT ${n} sets ${d} twice; keep one ${d} option`});continue}a.add(d)}let s=(c,d)=>{r.push({issue:"invalid-value",prop:c,message:d})};if(n==="PARTICLES"){let c={count:rl,color:Kt.particleColor,speed:Kt.particleSpeed,linked:!1},d=w(t.props,"COUNT");if(d!==void 0){let b=typeof d.value=="string"?Rs(d.value):null;b===null||b<1?s(d,`Invalid PARTICLES COUNT "${String(d.value)}": expected a whole number of particles such as "90" (1 or more)`):c.count=b}let p=w(t.props,"COLOR");p!==void 0&&(typeof p.value=="string"&&p.value.trim()!==""?c.color=p.value.trim():s(p,`Invalid PARTICLES COLOR "${String(p.value)}": expected a colour such as "#FFFFFF"`));let u=w(t.props,"SPEED");if(u!==void 0){let b=typeof u.value=="string"?u.value.trim().toLowerCase():"";b==="slow"||b==="normal"||b==="fast"?c.speed=b:s(u,`Invalid PARTICLES SPEED "${String(u.value)}": expected "slow", "normal" or "fast"`)}let f=w(t.props,"LINKED");f!==void 0&&(f.value===!0?c.linked=!0:f.value===!1?c.linked=!1:typeof f.value=="string"&&/^(true|false)$/i.test(f.value.trim())?c.linked=f.value.trim().toLowerCase()==="true":s(f,`Invalid PARTICLES LINKED "${String(f.value)}": write LINKED alone, LINKED TRUE or LINKED FALSE`));let h=w(t.props,"RELAXED");if(h!==void 0){let b=typeof h.value=="string"?h.value.trim():"";b===""?r.push({issue:"relaxed-without-reason",prop:h,message:'PARTICLES RELAXED needs a reason: the reason is recorded in the proof record so a reviewer can see why this page may exceed the particle budget. Write RELAXED "why this hero needs more particles".'}):c.relaxed=b}return{kind:n,particles:c,issues:r}}if(n==="REVEAL"){let c={stagger:Kt.revealStagger},d=w(t.props,"STAGGER");if(d!==void 0){let p=typeof d.value=="string"?Rs(d.value):null;p===null||p>2e3?s(d,`Invalid REVEAL STAGGER "${String(d.value)}": expected a delay in milliseconds from "0" to "2000", e.g. "120"`):c.stagger=p}return{kind:n,reveal:c,issues:r}}if(n==="PARALLAX"){let c={depth:Kt.parallaxDepth},d=w(t.props,"DEPTH");if(d!==void 0){let p=typeof d.value=="string"?Ps(d.value,0,1):null;p===null?s(d,`Invalid PARALLAX DEPTH "${String(d.value)}": expected a number from "0" (no lag) to "1" (strongest lag), e.g. "0.3"`):c.depth=p}return{kind:n,parallax:c,issues:r}}let o={from:Kt.gradientFrom,to:Kt.gradientTo,angle:Kt.gradientAngle};for(let c of["FROM","TO"]){let d=w(t.props,c);d!==void 0&&(typeof d.value=="string"&&d.value.trim()!==""?c==="FROM"?o.from=d.value.trim():o.to=d.value.trim():s(d,`Invalid GRADIENT ${c} "${String(d.value)}": expected a colour such as "#0B57D0"`))}let l=w(t.props,"ANGLE");if(l!==void 0){let c=typeof l.value=="string"?Ps(l.value,-360,360):null;c===null?s(l,`Invalid GRADIENT ANGLE "${String(l.value)}": expected degrees from "-360" to "360", e.g. "135"`):o.angle=c}return{kind:n,gradient:o,issues:r}}function Ui(t){return t.children.filter(e=>e.kind==="Effect")}function ct(t){let e={};for(let n of Ui(t)){let r=Bi(n);r!==null&&(r.particles&&e.particles===void 0&&(e.particles=r.particles),r.reveal&&e.reveal===void 0&&(e.reveal=r.reveal),r.parallax&&e.parallax===void 0&&(e.parallax=r.parallax),r.gradient&&e.gradient===void 0&&(e.gradient=r.gradient))}return e}function Ds(t){let e=ct(t),n=[];return e.gradient&&n.push("gradient"),e.parallax&&n.push("parallax"),e.particles&&n.push("particles"),e.reveal&&n.push("reveal"),n.sort()}var sl=new Set(["Leaf","Container","Form","Image","Link","Button","Input","Video","Tabs","Accordion","Countdown","OpenHours","Playground","DataTable","DataForm","DataStats","Call","PayButton"]);function al(t){return"props"in t&&Array.isArray(t.props)?t.props:[]}function gt(t){return t.children.filter(e=>sl.has(e.kind)&&il(al(e),"REVEAL")===void 0)}function Ct(t){let e={hasParticles:!1,hasReveal:!1,hasParallax:!1,hasGradient:!1,kinds:[],count:0,particleCounts:[],particleTotal:0,particleMax:0,particleRelaxed:[],revealElements:0},n=new Set;return se(t.page?.body?.children??[],r=>{if(r.kind!=="Container"||!mt.has(r.tag))return;let i=ct(r);i.particles&&(e.hasParticles=!0,n.add("particles"),e.count+=1,e.particleCounts.push(i.particles.count),e.particleTotal+=i.particles.count,e.particleMax=Math.max(e.particleMax,i.particles.count),i.particles.relaxed&&e.particleRelaxed.push(i.particles.relaxed)),i.reveal&&(e.hasReveal=!0,n.add("reveal"),e.count+=1,e.revealElements+=gt(r).length),i.parallax&&(e.hasParallax=!0,n.add("parallax"),e.count+=1),i.gradient&&(e.hasGradient=!0,n.add("gradient"),e.count+=1)}),e.kinds=[...n].sort(),e}function Dr(t){if(t.kinds.length!==0)return{kinds:[...t.kinds],count:t.count,...t.hasParticles?{particles:[t.particleTotal,t.particleMax]}:{},...t.particleRelaxed.length>0?{particleRelaxed:[...t.particleRelaxed]}:{}}}var ol=["TOGGLE","SHOW","HIDE","OPEN","CLOSE","COPY","SHARE"],Br=new Set(["TOGGLE","SHOW","HIDE","OPEN","CLOSE"]),Fn=["fade","slide","zoom"],ll=["EQUALS","NOTEQUALS","EMPTY","NOTEMPTY"];function Ht(t){let e=t.trim();if(e==="")return null;let n=e.indexOf(" "),r=(n<0?e:e.slice(0,n)).toUpperCase(),i=n<0?"":e.slice(n+1).trim();if(!ol.includes(r))return null;let a=r;return Br.has(a)&&!Kn(i)||a==="COPY"&&i===""?null:{verb:a,arg:i}}function Kn(t){return/^[A-Za-z][A-Za-z0-9_-]*$/.test(t)}function Ur(t){return t.arg===""?t.verb:`${t.verb}:${t.arg}`}function Gt(t){let e=t.trim();if(e==="")return null;let n=e.split(/\s+/);for(let r=1;r<n.length;r++){let i=n[r].toUpperCase();if(ll.includes(i)){let a=n.slice(0,r).join(" "),s=n.slice(r+1).join(" ");return(i==="EQUALS"||i==="NOTEQUALS")&&s===""?null:{field:a,op:i,value:s}}}return null}function Ge(t){return t.trim().toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"")}function qt(t){let e=t.trim();if(!/^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2})?(Z|[+-]\d{2}:?\d{2})?)?$/.test(e))return null;let n=Date.parse(e.replace(" ","T"));return Number.isNaN(n)?null:n}function Hn(t){return new Date(t).toLocaleDateString("en-GB",{day:"numeric",month:"long",year:"numeric",timeZone:"UTC"})}var Mi={su:0,mo:1,tu:2,we:3,th:4,fr:5,sa:6};function $s(t){let e=/^(\d{1,2}):(\d{2})$/.exec(t.trim());if(!e)return null;let n=Number(e[1]),r=Number(e[2]);return n>24||r>59||n===24&&r!==0?null:n*60+r}function cl(t){let e=[];for(let n of t.split(",")){let r=n.trim().toLowerCase(),i=/^([a-z]{2})-([a-z]{2})$/.exec(r);if(i){let s=Mi[i[1]],o=Mi[i[2]];if(s===void 0||o===void 0)return null;let l=s;for(let c=0;c<7&&(e.push(l),l!==o);c++)l=(l+1)%7;continue}let a=Mi[r];if(a===void 0)return null;e.push(a)}return e}function Bs(t){let e=[[],[],[],[],[],[],[]],n=t.split(";").map(r=>r.trim()).filter(Boolean);if(n.length===0)return null;for(let r of n){let i=/^([A-Za-z,-]+)\s+(.+)$/.exec(r);if(!i)return null;let a=cl(i[1]);if(a===null)return null;let s=i[2].trim();if(!/^closed$/i.test(s))for(let o of s.split(",")){let l=/^(\d{1,2}:\d{2})-(\d{1,2}:\d{2})$/.exec(o.trim());if(!l)return null;let c=$s(l[1]),d=$s(l[2]);if(c===null||d===null)return null;d<=c&&(d+=1440);for(let p of a)e[p].push({open:c,close:d})}}for(let r of e)r.sort((i,a)=>i.open-a.open);return e}function $r(t,e){if(!t)return;let n=w(t,e);return n&&typeof n.value=="string"?n.value:void 0}function dl(t){return t.kind==="Container"||t.kind==="Form"?t.props??[]:t.kind==="Image"||t.kind==="Link"||t.kind==="Button"||t.kind==="Input"||t.kind==="Video"||t.kind==="Slide"||t.kind==="Tabs"||t.kind==="Accordion"||t.kind==="Modal"||t.kind==="Countdown"||t.kind==="OpenHours"?t.props:[]}function _e(t){let e=[],n=[],r={ids:e,clicks:n,hasTabs:!1,hasAccordion:!1,hasModal:!1,hasCountdown:!1,hasOpenHours:!1,hasReveal:!1,hasShowIf:!1,hasToggle:!1,hasCopy:!1,hasShare:!1,initiallyHidden:new Set,kinds:[],count:0},i=new Set,a=new Set,s=new Set,o=new Set,l=t.page?.body?.children??[];se(l,d=>{let p=dl(d),u=$r(p,"ID");if(d.kind==="Modal"?(e.push({id:d.id,kind:"modal",span:d.idSpan??d.span}),r.hasModal=!0,r.count+=1):d.kind==="Tabs"?(r.hasTabs=!0,r.count+=1,u&&e.push({id:u,kind:"tabs",span:w(p,"ID")?.span??d.span})):d.kind==="Accordion"?(r.hasAccordion=!0,r.count+=1,u&&e.push({id:u,kind:"accordion",span:w(p,"ID")?.span??d.span})):d.kind==="Countdown"?(r.hasCountdown=!0,r.count+=1):d.kind==="OpenHours"?(r.hasOpenHours=!0,r.count+=1):u&&e.push({id:u,kind:"element",span:w(p,"ID")?.span??d.span}),u){let h=w(p,"OPEN");h&&(h.value===!0||typeof h.value=="string"&&h.value.toLowerCase()==="true")&&i.add(u);let b=w(p,"HIDDEN");b&&(b.value===!0||typeof b.value=="string"&&b.value.toLowerCase()==="true")&&a.add(u)}$r(p,"REVEAL")!==void 0&&(r.hasReveal=!0,r.count+=1),d.kind==="Container"&&ct(d).reveal&&(r.hasReveal=!0,r.count+=gt(d).length),$r(p,"SHOWIF")!==void 0&&(r.hasShowIf=!0);let f=$r(p,"ONCLICK");if(f!==void 0){let h=Ht(f);h&&(n.push({action:h,span:w(p,"ONCLICK")?.span??d.span}),r.count+=1,h.verb==="TOGGLE"&&o.add(h.arg),h.verb==="SHOW"&&s.add(h.arg),h.verb==="COPY"&&(r.hasCopy=!0),h.verb==="SHARE"&&(r.hasShare=!0))}});for(let d of a)r.initiallyHidden.add(d);for(let d of s)r.initiallyHidden.add(d);for(let d of o)i.has(d)||r.initiallyHidden.add(d);r.hasToggle=n.some(d=>Br.has(d.action.verb)&&d.action.verb!=="OPEN"&&d.action.verb!=="CLOSE");let c=[];return r.hasTabs&&c.push("tabs"),r.hasAccordion&&c.push("accordion"),r.hasModal&&c.push("modal"),r.hasToggle&&c.push("toggle"),r.hasReveal&&c.push("reveal"),r.hasCountdown&&c.push("countdown"),r.hasOpenHours&&c.push("openhours"),r.hasCopy&&c.push("copy"),r.hasShare&&c.push("share"),r.hasShowIf&&c.push("showif"),r.kinds=c.sort(),r}function jt(t,e){return t==="tabs"?`k-tabs-${e}`:t==="pg"?`k-pg-${e}`:`k-acc-${e}`}function Mr(t){if(t.kinds.length!==0)return{kinds:[...t.kinds],count:t.count}}var Us="google:",pl={woff2:"woff2",woff:"woff",ttf:"truetype",otf:"opentype"};function Fr(t){return t.startsWith(Us)}function Ms(t){let e=t.slice(Us.length),n=e.lastIndexOf(":");if(n>0){let r=e.slice(n+1);if(/^[\d,\s]+$/.test(r)){let i=r.split(",").map(a=>Number.parseInt(a.trim(),10)).filter(a=>Number.isFinite(a));return{family:e.slice(0,n).trim(),weights:i}}}return{family:e.trim(),weights:[]}}function Kr(t){let e=t.filter(r=>Fr(r.source));return e.length===0?null:`https://fonts.googleapis.com/css2?${e.map(r=>{let{family:i,weights:a}=Ms(r.source),s=i.replace(/\s+/g,"+");if(a.length===0)return{family:i,param:`family=${s}`};let o=[...new Set(a)].sort((l,c)=>l-c);return{family:i,param:`family=${s}:wght@${o.join(";")}`}}).sort((r,i)=>r.family.localeCompare(i.family)).map(r=>r.param).join("&")}&display=swap`}function Fs(t){let e=t.split("?")[0].split("#")[0],n=e.lastIndexOf(".");return n<0?null:pl[e.slice(n+1).toLowerCase()]??null}function Hr(t){let e=[];for(let n of t){if(Fr(n.source))continue;let r=Fs(n.source),i=r?` format("${r}")`:"",a=["@font-face {",`  font-family: "${n.family}";`,`  src: url("${n.source}")${i};`,`  font-display: ${n.display??"swap"};`];n.weight&&a.push(`  font-weight: ${n.weight};`),n.style&&a.push(`  font-style: ${n.style};`),a.push("}"),e.push(a.join(`
`))}return e.join(`
`)}function Gr(t){let e=t.filter(r=>!Fr(r.source)).map(r=>r.source),n=r=>r.toLowerCase().endsWith(".woff2")?0:1;return e.map((r,i)=>({p:r,i})).sort((r,i)=>n(r.p)-n(i.p)||r.i-i.i).map(r=>r.p)}function Ks(t){if(!t.family||t.family.trim().length===0)return"font family must not be empty";if(!t.source||t.source.trim().length===0)return"font source must not be empty";if(Fr(t.source)){let{family:e,weights:n}=Ms(t.source);if(e.length===0)return"google font source must name a family, e.g. google:Inter";for(let r of n)if(r<100||r>900)return`google font weight ${r} is outside 100-900`}else if(!Fs(t.source))return"local font source must end in .woff2, .woff, .ttf or .otf";if(t.weight!==void 0&&t.weight!=="variable"){let e=Number(t.weight);if(!Number.isInteger(e)||e<100||e>900)return`font weight must be a number 100-900 or "variable", got "${t.weight}"`}return null}function jr(t,e){return t.a>=1?t:{r:t.r*t.a+e.r*(1-t.a),g:t.g*t.a+e.g*(1-t.a),b:t.b*t.a+e.b*(1-t.a),a:1}}function Gs(t,e){return{r:t.r*(1-e),g:t.g*(1-e),b:t.b*(1-e),a:1}}function qs(t,e){return{r:t.r+(255-t.r)*e,g:t.g+(255-t.g)*e,b:t.b+(255-t.b)*e,a:1}}function js(t,e,n=4.5){let r=ot(t),i=ot(e);if(r===null||i===null)return null;let a=i.a<1?jr(i,{r:255,g:255,b:255,a:1}):i,s=jr(r,a),o=u=>{let f=Le(u,e);return f!==null&&f>=n},l=lt(s);if(o(l))return l;let c=u=>{if(!o(lt(u(s,1))))return null;let f=0,h=1;for(let b=0;b<48;b+=1){let m=(f+h)/2;o(lt(u(s,m)))?h=m:f=m}return{t:h,hex:lt(u(s,h))}},d=c(Gs),p=c(qs);return d===null?p?.hex??null:p===null||d.t<=p.t?d.hex:p.hex}function ul(t,e,n){let r=ot(t);if(r===null)return null;let i=s=>e.every(o=>{let l=Le(s,o);return l!==null&&l>=n}),a=e.length===1?js(t,e[0],n):null;if(a!==null&&i(a))return a;for(let s=0;s<=100;s+=1){let o=s/100;for(let l of[lt(Gs(r,o)),lt(qs(r,o))])if(i(l))return l}return null}function fe(t,e){if(t===void 0)return;let n=e.toUpperCase();return t.find(r=>r.name.toUpperCase()===n)}function xe(t,e){let n=fe(t,e);return n!==void 0&&typeof n.value=="string"?n.value:void 0}function qe(t,e){for(let n of t){let r=fe(n,e);if(r!==void 0)return r}}function Wt(t,e){let n=qe(t,e);return n!==void 0&&typeof n.value=="string"?n.value:void 0}function Ws(t,e){let n=new Map((t.styles?.classes??[]).map(a=>[a.name,a])),r=new Map,i=(a,s)=>{if(s.has(a))return;s.add(a);let o=n.get(a);if(o!==void 0){o.extends!==void 0&&i(o.extends,s);for(let l of o.props)r.set(l.name.toUpperCase(),l)}};for(let a of e)i(a,new Set);return[...r.values()]}function Gn(t,e){let n=xe(e,"CLASS");return n===void 0?[]:Ws(t,n.split(/\s+/).filter(Boolean))}function dt(t,e){return t.style?.rules.find(n=>n.selector.toUpperCase()===e)?.props}function De(t){if(t===void 0)return null;let e=t.trim().toLowerCase(),n=/^clamp\(\s*([0-9.]+)px/.exec(e);if(n!==null)return Number(n[1]);let r=/^([0-9.]+)(px|rem|em)?$/.exec(e);if(r===null)return null;let i=Number(r[1]);return Number.isFinite(i)?r[2]==="rem"||r[2]==="em"?i*16:i:null}function fl(t){if(t===void 0)return null;let e=t.trim().split(/\s+/).filter(Boolean).map(s=>De(s));if(e.length===0||e.length>4||e.some(s=>s===null))return null;let[n,r,i,a]=e;switch(e.length){case 1:return{top:n,right:n,bottom:n,left:n};case 2:return{top:n,right:r,bottom:n,left:r};case 3:return{top:n,right:r,bottom:i,left:r};default:return{top:n,right:r,bottom:i,left:a}}}function hl(t){if(t===void 0)return 0;let e=/([0-9.]+)px/.exec(t);return e===null?0:Number(e[1])}function ml(t){if(t===void 0)return!1;let e=t.trim().toLowerCase();if(e==="bold"||e==="bolder")return!0;let n=Number(e);return Number.isFinite(n)&&n>=700}function bt(t,e,n=16,r=!1){let i=t??n,a=e!==void 0?ml(e):r;return i>=24||i>=18.66&&a?3:4.5}var gl={H1:32,H2:24,H3:18.72};function qr(t){return String(Math.round(t*10)/10)}function Yt(t,e,n){let r=t.valueSpan??t.span;return{description:n,edits:[{line:r.line,column:r.column,endLine:r.endLine,endColumn:r.endColumn,newText:t.valueSpan!==void 0?`"${e}"`:`${t.name} "${e}"`}]}}function Fi(t,e,n){return{description:n,edits:[{line:t.line+1,column:1,endLine:t.line+1,endColumn:1,newText:`    ${e}
`}]}}function bl(t){return t.replace(/\\/g,"\\\\").replace(/"/g,'\\"')}function yl(t,e){let n={images:[],headings:[],buttons:[],links:[],containerChecks:[],plainLinkBgs:new Set,navs:[],mains:[],inputs:[]},r=new Map,i=t.style?.props,a=fe(dt(t,"P"),"COLOR"),s=(c,d,p,u)=>{let f=c.bgOwner;if(f===null)return;let h=`${f.span.line}:${f.span.column}|${p}|${c.sizePx??""}|${c.weight??""}`,b=r.get(h);b===void 0&&(b={owner:f,fg:p,fgProp:u,fgLocal:u!==void 0&&u===f.colorProp,bodyText:!1,headingText:!1,sizePx:c.sizePx,weight:c.weight},r.set(h,b),n.containerChecks.push(b)),d==="body"?b.bodyText=!0:b.headingText=!0},o=(c,d)=>{for(let p of c)switch(p.kind){case"Leaf":{if(p.tag==="H1"||p.tag==="H2"||p.tag==="H3")n.headings.push({node:p,level:Number(p.tag[1]),bg:d.bgOwner?.bg??e}),fe(dt(t,p.tag),"COLOR")===void 0&&s(d,"heading",d.fg,d.fgProp);else if(p.tag==="P"||p.tag==="TEXT"||p.tag==="ITEM"||p.tag==="CELL"){let u=p.tag==="P"&&a!==void 0?a:d.fgProp,f=p.tag==="P"&&a!==void 0&&typeof a.value=="string"?a.value:d.fg;s(d,"body",f,u)}break}case"Image":case"Slide":n.images.push(p);break;case"Button":n.buttons.push({node:p,bg:d.bgOwner?.bg??e});break;case"Input":n.inputs.push(p);break;case"Link":{n.links.push({node:p,bg:d.bgOwner?.bg??e});let u=Gn(t,p.props);!(fe(p.props,"COLOR")!==void 0||fe(p.props,"BACKGROUND")!==void 0||fe(u,"COLOR")!==void 0||fe(u,"BACKGROUND")!==void 0)&&d.bgOwner!==null&&(d.bgOwner.colorProp!==void 0?s(d,"body",d.fg,d.fgProp):n.plainLinkBgs.add(d.bgOwner.bg));break}case"Container":{p.tag==="NAV"&&n.navs.push(p),p.tag==="MAIN"&&n.mains.push(p);let u=Gn(t,p.props),f=[p.props,u,dt(t,p.tag)],h=qe(f,"BACKGROUND"),b=qe(f,"COLOR"),m=qe(f,"SIZE"),y=qe(f,"WEIGHT"),x={bgOwner:h!==void 0&&typeof h.value=="string"?{label:p.tag,span:p.span,bg:h.value,bgProp:h,colorProp:b}:d.bgOwner,fg:b!==void 0&&typeof b.value=="string"?b.value:d.fg,fgProp:b??d.fgProp,sizePx:m!==void 0?De(typeof m.value=="string"?m.value:void 0)??d.sizePx:d.sizePx,weight:y!==void 0&&typeof y.value=="string"?y.value:d.weight};o(p.children,x);break}case"Form":{let f=[p.props??[],dt(t,"FORM")],h=qe(f,"BACKGROUND"),b=qe(f,"COLOR"),m={bgOwner:h!==void 0&&typeof h.value=="string"?{label:"FORM",span:p.span,bg:h.value,bgProp:h,colorProp:b}:d.bgOwner,fg:b!==void 0&&typeof b.value=="string"?b.value:d.fg,fgProp:b??d.fgProp,sizePx:d.sizePx,weight:d.weight};o(p.children,m);break}case"Plugin":o(p.children,d);break;default:break}},l=fe(i,"COLOR");return o(t.body?.children??[],{bgOwner:null,fg:l!==void 0&&typeof l.value=="string"?l.value:"#000000",fgProp:l,sizePx:De(xe(i,"SIZE")),weight:xe(i,"WEIGHT")}),n}function vl(t,e){for(let n of t.images){if(fe(n.props,"ALT")!==void 0)continue;let r=n.kind==="Image"?"IMAGE":"SLIDE",i;if(n.text!==null&&n.props.length===0){let s=" ".repeat(Math.max(0,n.span.column-1));i={description:'Rewrite as a block and add ALT "\u2026" describing the image (ALT "" only if purely decorative)',edits:[{line:n.span.line,column:n.span.column,endLine:n.span.endLine,endColumn:n.span.endColumn,newText:`${r}
${s}    SOURCE "${bl(n.text)}"
${s}    ALT ""
${s}END`}]}}else i=Fi(n.span,'ALT ""','Add ALT "\u2026" describing the image (ALT "" only if purely decorative)');let a=Q("KL3014",`${r} missing ALT text: add ALT describing the image for screen-reader users (ALT "" only if purely decorative)`,n.span);a.fix=i,e.push(a)}}function xl(t,e){let n=t.headings;if(n.length===0)return;let r=(l,c,d)=>({description:d,edits:[{line:l.span.line,column:l.span.column,endLine:l.span.line,endColumn:l.span.column+2,newText:c}]}),i=(l,c,d)=>{let p=me("KL3050",l,c.span);p.fix=d,e.push(p)},a=!1,s=0,o=n.some(l=>l.level===1);n.forEach(({node:l,level:c},d)=>{d===0&&c!==1&&!o?i(`First heading is H${c}: a page should start with an H1 so assistive technology gets the document title first`,l,r(l,"H1","Change this heading to H1")):c===1&&a?i("Multiple H1 headings: a page should have one H1 (the document title); demote this one to H2",l,r(l,"H2","Change this heading to H2")):d>0&&c>s+1&&i(`Heading level skips from H${s} to H${c}: use H${s+1} next so the outline has no gaps`,l,r(l,`H${s+1}`,`Change this heading to H${s+1}`)),c===1&&(a=!0),s=c})}function Wr(t,e){let n=ot(t);if(n===null||n.a>=1)return t;let r=ot(e??"#ffffff")??{r:255,g:255,b:255,a:1};return lt(jr(n,r.a<1?jr(r,{r:255,g:255,b:255,a:1}):r))}function kl(t){let e=Wr(t.bg,t.backdrop),n=Le(t.fg,e);if(n===null||n>=t.threshold)return null;let r=[e,...(t.alsoBgs??[]).map(c=>Wr(c,t.backdrop))],i,a="Choose colours with a higher contrast ratio.",s=ul(t.fg,r,t.threshold);if(s!==null){let c=Le(s,e),d=c===null?"":` (${c.toFixed(2)}:1)`;if(t.fixFor!==void 0)i=t.fixFor(s),a=`${i.description}${d}.`;else if(t.fgProp!==void 0)i=Yt(t.fgProp,s,`Change the text colour to ${s}${d}`),a=`Change the text colour to ${s}${d} or choose another colour that reaches ${t.threshold.toFixed(1)}:1.`;else if(t.bgProp!==void 0){let p=js(e,t.fg,t.threshold);if(p!==null){let u=Le(t.fg,p),f=u===null?"":` (${u.toFixed(2)}:1)`;i=Yt(t.bgProp,p,`Change the background colour to ${p}${f}`),a=`Change the background colour to ${p}${f} or choose another colour that reaches ${t.threshold.toFixed(1)}:1.`}}else a=`Use ${s} for the text${d} or choose another colour that reaches ${t.threshold.toFixed(1)}:1.`}let o=t.threshold<=3,l=me("KL3051",`Contrast ${n.toFixed(2)}:1 for ${t.label} (${t.fg} on ${e===t.bg?t.bg:`${t.bg} over ${t.backdrop??"#ffffff"} (${e})`}) is below WCAG AA ${t.threshold.toFixed(1)}:1 for ${o?"large":"normal"} text. ${a}`,t.span);return i!==void 0&&(l.fix=i),l}function Sl(t,e,n){let r=new Set,i=y=>{let x=y.fgProp?.span??y.bgProp?.span??y.span,g=y.dedupeKey??`${y.fg.toLowerCase()}|${y.bg.toLowerCase()}|${y.threshold}|${x.line}:${x.column}`;if(r.has(g))return;r.add(g);let T=kl({backdrop:c,...y});T!==null&&n.push(T)},a=t.style?.props,s=fe(a,"COLOR"),o=fe(a,"BACKGROUND"),l=s!==void 0&&typeof s.value=="string"?s.value:"#000000",c=o!==void 0&&typeof o.value=="string"?o.value:"#ffffff",d=De(xe(a,"SIZE")),p=xe(a,"WEIGHT");if(s!==void 0||o!==void 0){let y=De(xe(dt(t,"P"),"SIZE"))??d;i({label:"page text",fg:l,bg:c,threshold:bt(y,p),span:(s??o)?.span??t.span,fgProp:s,bgProp:o})}for(let y of["H1","H2","H3"]){let x=dt(t,y),g=fe(x,"COLOR");if(g===void 0||typeof g.value!="string")continue;let T=xe(x,"BACKGROUND"),L=T!==void 0?[T]:[...new Set(e.headings.filter(R=>R.node.tag===y).map(R=>R.bg))],C=L.length>0?L:[c],O=bt(De(xe(x,"SIZE"))??d,xe(x,"WEIGHT")??p,gl[y],!0),$=C[0],H=Number.POSITIVE_INFINITY;for(let R of C){let G=Le(g.value,Wr(R,c));G!==null&&G<H&&(H=G,$=R)}i({label:`${y} heading text`,fg:g.value,bg:$,threshold:O,span:g.span,fgProp:g,alsoBgs:C.filter(R=>R!==$)})}let u=dt(t,"BUTTON"),f=fe(u,"COLOR"),h=fe(u,"BACKGROUND");(f!==void 0||h!==void 0)&&i({label:"BUTTON text",fg:f!==void 0&&typeof f.value=="string"?f.value:"#ffffff",bg:h!==void 0&&typeof h.value=="string"?h.value:"#0b57d0",threshold:bt(De(xe(u,"SIZE"))??d,xe(u,"WEIGHT")??p),span:(f??h)?.span??t.span,fgProp:f,bgProp:h});for(let{node:y,bg:x}of e.buttons){let g=Gn(t,y.props);if(!(fe(y.props,"COLOR")!==void 0||fe(y.props,"BACKGROUND")!==void 0||fe(y.props,"VARIANT")!==void 0||fe(g,"COLOR")!==void 0||fe(g,"BACKGROUND")!==void 0))continue;let L=[y.props,g,u],C=qe(L,"COLOR"),O=qe(L,"BACKGROUND"),$=(xe(y.props,"VARIANT")??"").trim().toLowerCase(),H=C!==void 0&&typeof C.value=="string"?C.value:$==="outline"?h!==void 0&&typeof h.value=="string"?h.value:"#0b57d0":"#ffffff",R=O!==void 0&&typeof O.value=="string"?O.value:$==="dark"?"#282A35":$==="outline"?x:"#0b57d0",G=y.text??xe(y.props,"TEXT")??"";i({label:G!==""?`BUTTON "${G.length>24?`${G.slice(0,24)}\u2026`:G}" text`:"BUTTON text",fg:H,bg:R,threshold:bt(De(Wt(L,"SIZE"))??d,Wt(L,"WEIGHT")??p),span:(C??O)?.span??y.span,fgProp:C,bgProp:O})}let b=dt(t,"LINK"),m=fe(b,"COLOR");if(m!==void 0&&typeof m.value=="string"){let y=xe(b,"BACKGROUND"),x=y!==void 0?[y]:[c,...e.plainLinkBgs],g=x[0],T=Number.POSITIVE_INFINITY;for(let L of x){let C=Le(m.value,Wr(L,c));C!==null&&C<T&&(T=C,g=L)}i({label:"LINK text",fg:m.value,bg:g,threshold:bt(De(xe(b,"SIZE"))??d,xe(b,"WEIGHT")??p),span:m.span,fgProp:m,alsoBgs:x.filter(L=>L!==g)})}for(let{node:y,bg:x}of e.links){let g=Gn(t,y.props);if(!(fe(y.props,"COLOR")!==void 0||fe(y.props,"BACKGROUND")!==void 0||fe(g,"COLOR")!==void 0||fe(g,"BACKGROUND")!==void 0))continue;let L=[y.props,g,b],C=qe(L,"COLOR"),O=qe(L,"BACKGROUND"),$=O!==void 0,H=C!==void 0&&typeof C.value=="string"?C.value:$?"#ffffff":"#0b57d0",R=O!==void 0&&typeof O.value=="string"?O.value:x,G=xe(y.props,"TEXT")??"";i({label:G!==""?`LINK "${G.length>24?`${G.slice(0,24)}\u2026`:G}" text`:"LINK text",fg:H,bg:R,threshold:bt(De(Wt(L,"SIZE"))??d,Wt(L,"WEIGHT")??p),span:(C??O)?.span??y.span,fgProp:C,bgProp:O})}for(let y of e.containerChecks){let x=y.bodyText?bt(y.sizePx,y.weight):bt(y.sizePx,y.weight,24,!0);i({label:`${y.owner.label} text`,fg:y.fg,bg:y.owner.bg,threshold:x,span:y.owner.bgProp?.span??y.owner.span,fgProp:y.fgLocal?y.fgProp:void 0,bgProp:y.owner.bgProp,fixFor:y.fgLocal?void 0:g=>Fi(y.owner.span,`COLOR "${g}"`,`Add COLOR "${g}" to the ${y.owner.label} so its text reaches ${x.toFixed(1)}:1`),dedupeKey:y.fgLocal?void 0:`container|${y.owner.span.line}:${y.owner.span.column}|${y.fg.toLowerCase()}|${y.owner.bg.toLowerCase()}|${x}`})}for(let y of t.styles?.classes??[]){let x=Ws(t,[y.name]),g=fe(x,"COLOR"),T=fe(x,"BACKGROUND");g===void 0||T===void 0||typeof g.value!="string"||typeof T.value!="string"||i({label:`CLASS "${y.name}" text`,fg:g.value,bg:T.value,threshold:bt(De(xe(x,"SIZE"))??d,xe(x,"WEIGHT")??p),span:g.span,fgProp:g,bgProp:T})}}function El(t,e,n){let r=t.style?.props,i=[...e.buttons.map(({node:a})=>({node:a,label:"BUTTON",rule:dt(t,"BUTTON")})),...e.links.map(({node:a})=>({node:a,label:"LINK",rule:dt(t,"LINK")}))];for(let{node:a,label:s,rule:o}of i){let l=Gn(t,a.props),c=[a.props,l,o,r],d=qe(c,"HEIGHT"),p=qe(c,"PADDING");if(d===void 0&&p===void 0)continue;let u=De(Wt(c,"SIZE"))??16,f=hl(Wt(c,"BORDER")),h,b=null;if(d!==void 0?h=De(typeof d.value=="string"?d.value:void 0):(b=fl(p!==void 0&&typeof p.value=="string"?p.value:void 0),h=b===null?null:u*1.2+b.top+b.bottom+2*f),h===null)continue;let m=De(Wt(c,"MINHEIGHT")),y=Math.max(h,m??0);if(y>=44)continue;let x;if(d!==void 0)x=Yt(d,"44px",'Increase HEIGHT to "44px"');else if(p!==void 0&&b!==null){let T=Math.max(0,Math.ceil((44-u*1.2-2*f)/2)),L=b.left===b.right?`${qr(b.right)}px`:`${qr(b.right)}px ${T}px ${qr(b.left)}px`,C=b.left===b.right?`${T}px ${L}`:`${T}px ${L}`;x=Yt(p,C,`Increase PADDING to "${C}"`)}let g=me("KL3052",`${s} tap target is about ${qr(y)}px tall, below the 44px minimum for comfortable tapping (WCAG 2.5.8): increase PADDING or set HEIGHT "44px"`,a.span);x!==void 0&&(g.fix=x),n.push(g)}}function wl(t,e,n){let r=t.body;if(r!==null){e.mains.length===0&&n.push(me("KL3053","Page has no MAIN landmark: wrap the main content in MAIN so assistive technology can jump straight to it",r.span));for(let i of e.mains.slice(1))n.push(me("KL3053","Multiple MAIN landmarks: a page should have one MAIN; use SECTION or DIV for the others",i.span));if(e.navs.length>1)for(let i of e.navs){let a=xe(i.props,"ARIA");(a===void 0||a.trim()==="")&&n.push(me("KL3053",'Multiple NAV landmarks: give each NAV an ARIA label (e.g. ARIA "Primary", ARIA "Footer") so screen-reader users can tell them apart',i.span))}for(let i of["HEADER","FOOTER"]){let a=r.children.filter(s=>s.kind==="Container"&&s.tag===i);for(let s of a.slice(1))n.push(me("KL3053",`Multiple top-level ${i} landmarks: a page should have one ${i}; nest or rename the others (SECTION/DIV)`,s.span))}}}var Ys=new Set(["click here","here","link","this link","this","click","tap here"]);function Hs(t){if(t===void 0)return null;let e=t.trim();if(e===""||e==="#")return null;if(/^mailto:/i.test(e))return"Email us";if(/^tel:/i.test(e))return"Call us";let r=e.replace(/^[a-z][a-z0-9+.-]*:\/\//i,"").split(/[/?#]/).filter(Boolean),i=r[r.length-1];if(i===void 0||r.length===1&&i.includes("."))return null;let a=i.replace(/\.[a-z0-9]+$/i,"");try{a=decodeURIComponent(a)}catch{}let s=a.replace(/[-_+]+/g," ").trim();return s===""||Ys.has(s.toLowerCase())?null:s.charAt(0).toUpperCase()+s.slice(1)}function Tl(t,e){let n=[...t.buttons.map(({node:r})=>({node:r,label:"BUTTON"})),...t.links.map(({node:r})=>({node:r,label:"LINK"}))];for(let{node:r,label:i}of n){let a=xe(r.props,"ARIA"),s=a!==void 0&&a.trim()!=="",o=fe(r.props,"TEXT"),l=r.text??(o!==void 0&&typeof o.value=="string"?o.value:"");if(!s&&l.trim()===""){let c=i==="LINK"?Hs(xe(r.props,"URL"))??"Link":"Button",d;if(r.text!==null){let u=r.textSpan??r.span;d={description:`Add the label "${c}" (replace it with the real ${i==="LINK"?"destination":"action"})`,edits:[{line:u.line,column:u.column,endLine:u.endLine,endColumn:u.endColumn,newText:`"${c}"`}]}}else o!==void 0?d=Yt(o,c,`Set TEXT to "${c}" (replace it with the real ${i==="LINK"?"destination":"action"})`):d=Fi(r.span,`TEXT "${c}"`,`Add TEXT "${c}" (replace it with the real ${i==="LINK"?"destination":"action"})`);let p=me("KL3054",`${i} has no accessible name: add TEXT "\u2026"${i==="LINK"?" naming its destination":" naming its action"} (or an ARIA label) so screen readers can announce it`,r.span);p.fix=d,e.push(p);continue}if(i==="LINK"&&!s){let c=l.trim().toLowerCase().replace(/[.!…]+$/,"");if(Ys.has(c)){let d=Hs(xe(r.props,"URL")),p;d!==null&&(r.text!==null&&r.textSpan!==void 0?p={description:`Change the link text to "${d}"`,edits:[{line:r.textSpan.line,column:r.textSpan.column,endLine:r.textSpan.endLine,endColumn:r.textSpan.endColumn,newText:`"${d}"`}]}:o!==void 0&&(p=Yt(o,d,`Change the link text to "${d}"`)));let u=me("KL3054",`Link text "${l.trim()}" does not describe its destination: use text that names the target page or action so the link makes sense out of context`,o?.span??r.span);p!==void 0&&(u.fix=p),e.push(u)}}}}function Ll(t,e){let n={EMAIL:"Email",TEL:"Phone",TEXTAREA:"Message",SELECT:"Choose an option",DATE:"Date",NUMBER:"Number",PASSWORD:"Password",URL:"Website"};for(let r of t.inputs){let i=fe(r.props,"NAME");if(i===void 0)continue;let a=typeof i.value=="string"?i.value:"";if(a.trim()!==""&&/[a-zA-Z0-9]/.test(a))continue;let s=(xe(r.props,"TYPE")??"TEXT").trim().toUpperCase(),o=n[s]??"Field",l=me("KL3084",`INPUT NAME ${a.trim()===""?"is empty":`"${a}" contains no letters or digits`}: NAME becomes the field's visible label, so this field has no accessible label. Give it a descriptive NAME such as "${o}"`,i.span);l.fix=Yt(i,o,`Set NAME to "${o}" (replace it with the field's real label)`),e.push(l)}}function _s(t){let e=t.page;if(e===null)return[];let n=fe(e.style?.props,"BACKGROUND"),r=n!==void 0&&typeof n.value=="string"?n.value:"#ffffff",i=yl(e,r),a=[];return vl(i,a),xl(i,a),Sl(e,i,a),El(e,i,a),wl(e,i,a),Tl(i,a),Ll(i,a),a}var Al=new Set(In.map(t=>t.name)),qn=new Set(rt.map(t=>t.name)),Cl=new Set(tn.filter(t=>t.kind!=="page"&&t.kind!=="block").map(t=>t.name)),Zs={Image:"IMAGE",Link:"LINK",Button:"BUTTON",Input:"INPUT",Video:"VIDEO",Slide:"SLIDE"};function je(t){let e=hs(Zs[t]);if(e===void 0)throw new Error(`grammar.ts is missing command for ${t}`);return e}var Nl={Image:new Set(Ut(je("Image"))),Link:new Set(Ut(je("Link"))),Button:new Set(Ut(je("Button"))),Input:new Set(Ut(je("Input"))),Video:new Set(Ut(je("Video"))),Slide:new Set(Ut(je("Slide")))},Ol={Image:Mt(je("Image")),Link:Mt(je("Link")),Button:Mt(je("Button")),Input:Mt(je("Input")),Video:Mt(je("Video")),Slide:Mt(je("Slide"))},Vr=["px","%","em","rem","vw","vh","ch"],Qe=String.raw`(?:\d+(?:\.\d+)?|\.\d+)`,Il=new RegExp(`^-?${Qe}(?:px|em|rem|vw|vh|ch|%)$`),Rl=new RegExp(`^${Qe}(?:px|em|rem|vw|vh|ch|%)$`),Pl=new RegExp(`^${Qe}(?:px|em|rem|vw|vh|ch|%)?$`),Vs=new RegExp(`^${Qe}px$`);function jn(t){return/^-?0(?:\.0+)?$/.test(t.trim())}function Ae(t,e={}){let n=t.trim().toLowerCase();return e.auto&&n==="auto"||jn(n)?!0:(e.negative?Il:Rl).test(n)}function Dl(t,e=!1){let n=t.trim().toLowerCase();return e&&n==="auto"?!0:Pl.test(n)}function zr(t){let e=[],n=0,r="";for(let i of t)i==="("?n+=1:i===")"&&(n-=1),i===","&&n===0?(e.push(r),r=""):r+=i;return e.push(r),e}function un(t,e={}){let n=/^clamp\((.*)\)$/i.exec(t.trim());if(n===null)return!1;let r=zr(n[1]).map(i=>i.trim());return r.length===3&&r.every(i=>Ae(i,e))}var $l={pixel:"px",pixels:"px",pxs:"px",percent:"%",percentage:"%",pc:"%",ems:"em",rems:"rem",vws:"vw",vhs:"vh",chs:"ch",frs:"fr"};function Ze(t,e=Vr){let n=t.trim(),r=new RegExp(`^(-?${Qe})([a-z%]*)$`,"i").exec(n);if(r===null)return null;let i=r[1],a=r[2].toLowerCase();if(a==="")return e.includes("px")?`${i}px`:null;let s=$l[a];if(s!==void 0&&e.includes(s))return`${i}${s}`;let o=ne(a,e,2);return o===null?null:`${i}${o}`}function Bl(t,e=Vr){let n=t.trim().split(/\s+/),r=!1,i=n.map(a=>{if(Ae(a,{negative:!0})||a.toLowerCase()==="auto")return a;let s=Ze(a,e);return s!==null&&(r=!0),s??a});return r?i.join(" "):null}function zs(t){let e=/^(\d+(?:\.\d+)?)px$/i.exec(t.trim());if(e===null)return null;let n=Number(e[1]);return n>=480&&n<=1600?n:null}var Ul=new Set(Object.keys(Zs)),Ml=new Set(tn.filter(t=>t.kind==="leaf").map(t=>t.name)),Fl=new Set(tn.filter(t=>t.kind==="container").map(t=>t.name)),Kl=new Set(An),Hl=new Set(Cn),Gl={SOURCE:'"image.jpg"',URL:'"/"',NAME:'"Field"',TYPE:'"TEXT"'},ql=new Set(Sr),Xr=String.raw`[+-]?(?:\d+(?:\.\d+)?|\.\d+)`;function Qs(t){return new RegExp(`^${Xr}%?$`).test(t.trim())}function Xs(t){return new RegExp(`^${Xr}%$`).test(t.trim())}function jl(t){return new RegExp(`^${Xr}(?:deg|grad|rad|turn)?$`,"i").test(t.trim())}function Wl(t){return Qs(t)}function $e(t){let e=t.trim();if(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(e)||ql.has(e.toLowerCase()))return!0;let n=/^(rgb|rgba|hsl|hsla)\((.*)\)$/is.exec(e);if(n===null)return!1;let r=n[1].toLowerCase(),i=n[2].trim(),a,s;if(i.includes(",")){let o=i.split(",").map(c=>c.trim()),l=r==="rgb"||r==="hsl"?3:4;if(o.length!==l)return!1;a=o.slice(0,3),s=o[3]}else{let o=i.split("/");if(o.length>2||(a=o[0].trim().split(/\s+/).filter(l=>l!==""),a.length!==3)||(s=o[1]?.trim(),s!==void 0&&s===""))return!1}return s!==void 0&&!Wl(s)?!1:r.startsWith("rgb")?a.every(Qs):jl(a[0])&&Xs(a[1])&&Xs(a[2])}function pt(t){let e=t.trim();if(e.startsWith("#")){let r=e.slice(1).replace(/[^0-9a-fA-F]/g,"");return r.length===0?null:r.length===1?`#${r.repeat(3)}`:r.length===2?`#${r.repeat(3)}`:r.length===3||r.length===4||r.length===6||r.length===8?`#${r}`:r.length===5?`#${r}${r.charAt(4)}`:r.length===7?`#${r.slice(0,6)}`:`#${r.slice(0,8)}`}if(/^[a-zA-Z]+$/.test(e))return ne(e.toLowerCase(),Sr);let n=/^(rgb|rgba|hsl|hsla)\((.*)\)$/is.exec(e);if(n!==null){let r=n[1].toLowerCase(),i=n[2].trim();if(i.includes(",")){let a=i.split(",").map(s=>s.trim());if(r==="rgb"&&a.length===4){let s=`rgba(${a.join(",")})`;return $e(s)?s:null}if(r==="rgba"&&a.length===3){let s=`rgb(${a.join(",")})`;return $e(s)?s:null}if((r==="hsl"||r==="hsla")&&a.length>=3){let s=a.map((l,c)=>(c===1||c===2)&&new RegExp(`^${Xr}$`).test(l)?`${l}%`:l),o=`${r}(${s.join(",")})`;return $e(o)?o:null}}}return null}function Yl(t){let e=t.trim();if(e==="")return null;if(e.startsWith("#")){let i=/^#[^\s]+/.exec(e);return i===null?null:{color:i[0],rest:e.slice(i[0].length).trim()}}let n=/^(rgba?|hsla?)\(/i.exec(e);if(n!==null){let i=0;for(let a=n[0].length-1;a<e.length;a+=1)if(e.charAt(a)==="(")i+=1;else if(e.charAt(a)===")"&&(i-=1,i===0))return{color:e.slice(0,a+1),rest:e.slice(a+1).trim()};return null}let r=/^[a-zA-Z]+/.exec(e);return r===null?null:{color:r[0],rest:e.slice(r[0].length).trim()}}function _l(t){return Ae(t,{negative:!0})}function ea(t){let e=t.trim();if(!/^[0-9a-zA-Z#.,%\s()/-]+$/.test(e))return e;let n=zr(e).map(r=>r.trim()).filter(r=>r!=="");if(n.length===0)return e;for(let r of n){let i=/^(linear|radial)-gradient\((.*)\)$/is.exec(r);if(i===null)return r;let a=i[1].toLowerCase(),s=zr(i[2]).map(d=>d.trim()).filter(d=>d!=="");if(s.length===0)return r;let o=0,l=s[0].toLowerCase();a==="linear"?(/^-?[0-9.]+(deg|grad|rad|turn)$/.test(l)||/^to\s+/.test(l))&&(o=1):(/^(circle|ellipse)\b/.test(l)||/\bat\b/.test(l)||/^[0-9.]+(px|%|em|rem|vw|vh|ch)(\s+[0-9.]+(px|%|em|rem|vw|vh|ch))?$/.test(l)||/^(closest|farthest)-(side|corner)$/.test(l))&&(o=1);let c=s.slice(o);if(c.length<2)return r;for(let d of c){let p=Yl(d);if(p===null)return d;if(!$e(p.color))return p.color;if(p.rest!==""){let u=p.rest.split(/\s+/).filter(f=>f!=="");if(u.length>2||!u.every(_l))return d}}}return null}function Gi(t){return ea(t)===null}function Js(t){let e=ea(t);if(e===null)return null;let n=pt(e);if(n===null)return null;let r=t.replace(e,n);return Gi(r)?r:null}function Vl(t){let e=t.trim();return/^linear-gradient\(/i.test(e)?Gi(e):!1}function Yr(t,e,n){let r=Gl[e]??'""';return{description:`Add ${e} ${r} to ${n}`,edits:[{line:t.line+1,column:1,endLine:t.line+1,endColumn:1,newText:`    ${e} ${r}
`}]}}var zl=new Set(["http","https","mailto","tel"]);function _r(t){return t.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"")}function Xl(t){let e=t.trim().split(/\s+/);if(e.length!==5)return!1;let n=[[0,59],[0,23],[1,31],[1,12],[0,7]],r={JAN:1,FEB:2,MAR:3,APR:4,MAY:5,JUN:6,JUL:7,AUG:8,SEP:9,OCT:10,NOV:11,DEC:12,SUN:0,MON:1,TUE:2,WED:3,THU:4,FRI:5,SAT:6},i=(s,o)=>/^\d+$/.test(s)?Number(s):o>=3&&r[s.toUpperCase()]!==void 0?r[s.toUpperCase()]:null,a=(s,o)=>{let[l,c]=n[o],[d,p]=s.split("/");if(p!==void 0&&(!/^\d+$/.test(p)||Number(p)<1))return!1;if(d==="*")return!0;let u=d.split("-");if(u.length===1){let f=i(u[0],o);return f!==null&&f>=l&&f<=c}if(u.length===2){let f=i(u[0],o),h=i(u[1],o);return f!==null&&h!==null&&f>=l&&h<=c&&f<=h}return!1};return e.every((s,o)=>s.split(",").every(l=>a(l,o)))}function Ki(t){let e=(t.type.toUpperCase()==="CHOICE"||t.type.toUpperCase()==="ENUM")&&t.choices&&t.choices.length>0?` "${t.choices.join(",")}"`:t.type.toUpperCase()==="RELATION"&&t.relation!==void 0?` "${t.relation}"`:"",n=`${t.private?" PRIVATE":""}${t.encrypted?" ENCRYPTED":""}${t.perUser?" PERUSER":""}${t.required?" REQUIRED":""}`+(t.onDelete?` ONDELETE ${t.onDelete}`:"");return`FIELD "${t.name}" ${t.type.toUpperCase()}${e}${n}`}function fn(t){let e=t.replace(/[\u0000-\u0020\u007f]/g,"");if(e==="")return!1;let n=/^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(e);if(n===null)return!0;let r=n[1].toLowerCase();return zl.has(r)}function Jl(t){return t.replace(/\\/g,"/").replace(/^\.?\//,"").replace(/^\//,"")}function Zl(t,e,n){let r=t.trim();if(r===""||r.startsWith("#")||/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(r)||r.startsWith("//"))return null;let i=r.split(/[?#]/)[0];if(i==="")return null;let a=i.split("/").pop()??"",s=/\.html?$/i.test(a),o=!a.includes(".");if(!s&&!(n&&o))return null;let l=[];if(!i.startsWith("/")){let d=(e??"").split("/").slice(0,-1);l.push(...d)}for(let d of i.split("/"))d===""||d==="."||(d===".."?l.pop():l.push(d));let c=l.join("/");return n&&o&&!/\.html?$/i.test(c),c}var Ve=class Ve{constructor(e,n={}){ye(this,"diagnostics",[]);ye(this,"registry");ye(this,"dataRepos");ye(this,"knownPages");ye(this,"colourLengthSpans",new Set);ye(this,"pageHasForm",!1);ye(this,"page",null);ye(this,"usedClasses",new Set);this.registry=e,this.dataRepos=n.dataRepos,this.knownPages=n.knownPages,e&&this.diagnostics.push(...e.diagnostics)}styleRuleProp(e,n){let r=this.page?.style?.rules.find(i=>i.selector.toUpperCase()===e);return r?w(r.props,n):void 0}reportError(e,n,r,i){let a=Q(e,n,r);i!==void 0&&(a.fix=i),this.diagnostics.push(a)}reportWarning(e,n,r){this.diagnostics.push(me(e,n,r))}replacePropFix(e,n,r){return{description:r,edits:[{line:e.span.line,column:e.span.column,endLine:e.span.endLine,endColumn:e.span.endColumn,newText:`${e.name} "${n}"`}]}}colourLengthSeen(e,n){let r=`${e}:${n.span.line}:${n.span.column}:${n.span.endLine}:${n.span.endColumn}`;return this.colourLengthSpans.has(r)?!0:(this.colourLengthSpans.add(r),!1)}checkColourProp(e,n){if(typeof e.value!="string"||e.token!==void 0&&e.value==="")return;let r=e.value.trim();if(e.name==="BACKGROUND"){if($e(r)||Gi(r)||this.colourLengthSeen("KL3093",e))return;let a=/gradient\(/i.test(r)?Js(r):pt(r);this.reportError("KL3093",`Invalid BACKGROUND "${e.value}" in ${n}: expected a CSS colour such as "#0B6E4F" or a gradient whose stops are valid colours, e.g. "linear-gradient(170deg,#102F63,#0D2B5C)"`,e.span,a===null?void 0:this.replacePropFix(e,a,`Change BACKGROUND to "${a}"`));return}if($e(r)||this.colourLengthSeen("KL3093",e))return;let i=pt(r)??"#1B5FD9";this.reportError("KL3093",`Invalid ${e.name} colour "${e.value}" in ${n}: expected #RGB, #RGBA, #RRGGBB, #RRGGBBAA, rgb()/rgba()/hsl()/hsla() with valid components, or a CSS named colour such as "navy"`,e.span,this.replacePropFix(e,i,`Change ${e.name} to "${i}"`))}checkBorderProp(e,n){if(typeof e.value!="string"||e.token!==void 0&&e.value==="")return;let r=e.value.trim(),i=/^(\S+)\s+(\S+)\s+(.+)$/s.exec(r);if(i===null){this.colourLengthSeen("KL3010",e)||this.reportError("KL3010",`Invalid ${e.name} "${e.value}" in ${n}: expected "1px solid #DDDDDD" (width, style solid | dashed | dotted, colour)`,e.span);return}let a=i[1],s=i[2].toLowerCase(),o=i[3].trim();if(!["solid","dashed","dotted"].includes(s)){if(!this.colourLengthSeen("KL3010",e)){let l=ne(s,["solid","dashed","dotted"]);this.reportError("KL3010",`Invalid ${e.name} "${e.value}" in ${n}: border style must be solid, dashed or dotted`,e.span,l===null?void 0:this.replacePropFix(e,`${a} ${l} ${o}`,`Change the border style to "${l}"`))}return}if(!Vs.test(a)&&!jn(a)&&!this.colourLengthSeen("KL3026",e)){let l=Ze(a,["px"])??"1px";this.reportError("KL3026",`Invalid ${e.name} width "${a}" in ${n}: expected a px width such as "1px"`,e.span,this.replacePropFix(e,`${l} ${s} ${o}`,`Change the border width to "${l}"`))}if(!$e(o)&&!this.colourLengthSeen("KL3093",e)){let l=pt(o)??"#DDDDDD";this.reportError("KL3093",`Invalid ${e.name} colour "${o}" in ${n}: expected a CSS colour such as "#DDDDDD" or "rgba(0,0,0,0.2)"`,e.span,this.replacePropFix(e,`${a} ${s} ${l}`,`Change the border colour to "${l}"`))}}checkShadowProp(e,n){if(typeof e.value!="string"||e.token!==void 0&&e.value==="")return;let r=e.value.trim();if(Si.includes(r.toLowerCase()))return;let i=r.split(/\s+/).filter(d=>d!==""),a=d=>new RegExp(`^-?${Qe}[a-z%]*$`,"i").test(d),s=0;for(;s<i.length&&s<4&&a(i[s]);)s+=1;if(s<3||s>=i.length){this.colourLengthSeen("KL3010",e)||this.reportError("KL3010",`Invalid SHADOW "${e.value}" in ${n}: expected "none", "card", "soft" or an explicit shadow such as "0 10px 28px rgba(0,0,0,0.35)"`,e.span);return}let o=i.slice(0,s),l=i.slice(s).join(" "),c=o.find(d=>!jn(d)&&!new RegExp(`^-?${Qe}(?:px)?$`).test(d));if(c!==void 0&&!this.colourLengthSeen("KL3026",e)){let d=o.map(p=>jn(p)||new RegExp(`^-?${Qe}(?:px)?$`).test(p)?p:Ze(p,["px"])??p);this.reportError("KL3026",`Invalid SHADOW length "${c}" in ${n}: shadow offsets use px, e.g. "0 10px 28px rgba(0,0,0,0.35)"`,e.span,this.replacePropFix(e,`${d.join(" ")} ${l}`,"Use px shadow offsets"))}if(!$e(l)&&!this.colourLengthSeen("KL3093",e)){let d=pt(l)??"rgba(0,0,0,0.35)";this.reportError("KL3093",`Invalid SHADOW colour "${l}" in ${n}: expected a CSS colour such as "rgba(0,0,0,0.35)"`,e.span,this.replacePropFix(e,`${o.join(" ")} ${d}`,`Change the shadow colour to "${d}"`))}}checkOverlayProp(e,n){if(typeof e.value!="string"||e.token!==void 0&&e.value==="")return;let r=e.value.trim();if(/^(dark|light)$/i.test(r)||$e(r)||this.colourLengthSeen("KL3093",e))return;let i=pt(r)??ne(r.toLowerCase(),["dark","light",...Sr])??"dark";this.reportError("KL3093",`Invalid OVERLAY "${e.value}" in ${n}: expected "dark", "light" or a CSS colour such as "rgba(1,10,30,0.6)"`,e.span,this.replacePropFix(e,i,`Change OVERLAY to "${i}"`))}checkStrokeProp(e,n){if(typeof e.value!="string"||e.token!==void 0&&e.value==="")return;let r=e.value.trim(),i=/^(\S+)\s+(.+)$/s.exec(r);if(i===null){this.colourLengthSeen("KL3093",e)||this.reportError("KL3093",`Invalid STROKE "${e.value}" in ${n}: expected a width and colour such as "2px #0B4FC0"`,e.span);return}let a=i[1],s=i[2].trim();if(!(!a.endsWith("%")&&Ae(a))&&!this.colourLengthSeen("KL3026",e)){let l=Ze(a,["px","em","rem","vw","vh","ch"])??"2px";this.reportError("KL3026",`Invalid STROKE width "${a}" in ${n}: expected a length such as "2px"`,e.span,this.replacePropFix(e,`${l} ${s}`,`Change the stroke width to "${l}"`))}if(!$e(s)&&!this.colourLengthSeen("KL3093",e)){let l=pt(s)??"#0B4FC0";this.reportError("KL3093",`Invalid STROKE colour "${s}" in ${n}: expected a CSS colour such as "#0B4FC0"`,e.span,this.replacePropFix(e,`${a} ${l}`,`Change the stroke colour to "${l}"`))}}checkLengthProp(e,n){if(typeof e.value!="string"||e.token!==void 0&&e.value==="")return;let r=e.name,i=e.value.trim(),a=i.toLowerCase(),s=i.split(/\s+/).filter(f=>f!==""),o=["GUTTER","SPACING","SLIDEWIDTH","ICONSIZE","MINWIDTH","ANCHOROFFSET","INSET","BLUR","TRACKPAD","LABELSIZE","LIFT","MINHEIGHT","SIZESMALL","WIDTHSMALL","HEIGHTSMALL","ICONGAP"].includes(r),l=!0,c="",d="16px";if(o)l=Vs.test(i)||jn(i),c='a px value such as "20px"',d="20px";else if(r==="SIZE")l=Ae(i)||un(i),c='a size such as "17px", "1.1em" or "clamp(30px,5vw,44px)" (units: px, %, em, rem, vw, vh, ch)',d="16px";else if(r==="WIDTH")l=a==="auto"||a==="fit"||Ae(i)||un(i),c='a width such as "600px", "100%", "62ch", "fit" or "auto"',d="600px";else if(r==="HEIGHT")l=a==="auto"||Ae(i)||un(i),c='a height such as "340px" or "auto"',d="340px";else if(r==="PADDING"||r==="PADDINGSMALL")l=s.length>=1&&s.length<=4&&s.every(f=>Ae(f)),c='1-4 sizes such as "14px" or "10px 20px"',d="12px";else if(r==="MARGIN")l=s.length>=1&&s.length<=4&&s.every(f=>f.toLowerCase()==="auto"||Ae(f,{negative:!0})),c='1-4 sizes such as "8px" or "0px auto"',d="8px";else if(["MARGINTOP","MARGINBOTTOM","MARGINLEFT","MARGINRIGHT"].includes(r))l=a==="auto"||Ae(i,{negative:!0}),c='a size such as "24px" (negative values overlap, e.g. "-70px")',d="0px";else if(r==="RADIUS")l=(s.length===1||s.length===4)&&s.every(f=>Ae(f)),c='one size such as "16px" or four per-corner sizes such as "24px 24px 0px 0px"',d="12px";else if(r==="GAP")l=s.length>=1&&s.length<=2&&s.every(f=>Ae(f)),c='a gap such as "16px"',d="16px";else if(r==="LINEHEIGHT")l=new RegExp(`^${Qe}$`).test(i)||Ae(i)||un(i),c='a line height such as "1.5", "24px" or "150%"',d="1.5";else if(r==="LETTERSPACING")l=Ae(i),c='a size such as "2px" or "0.18em"',d="0px";else if(r==="RATIOS"){let f=i.split(",").map(h=>h.trim()).filter(h=>h!=="");l=f.length>0&&f.every(h=>h.toLowerCase()==="auto"||new RegExp(`^${Qe}(?:fr|px)$`).test(h)),c='comma-separated fr shares, px widths or "auto", e.g. "1.05fr,0.95fr" or "700px,412px"',d="1fr,1fr"}else return;if(l||this.colourLengthSeen("KL3026",e))return;let p=null;if(r==="RATIOS"){let h=i.split(",").map(b=>b.trim()).map(b=>b.toLowerCase()==="auto"||new RegExp(`^${Qe}(?:fr|px)$`).test(b)?b:Ze(b,["px","fr"])??b).join(",");p=h!==i?h:null}else if(/^clamp\(/i.test(i)){let f=/^clamp\((.*)\)$/is.exec(i);if(f!==null){let b=`clamp(${zr(f[1]).map(m=>{let y=m.trim();return Ae(y,{negative:!0})?y:Ze(y)??y}).join(",")})`;p=un(b)?b:null}}else s.length>1?p=Bl(i,o?["px"]:Vr):p=Ze(i,o?["px"]:Vr);let u=p??d;this.reportError("KL3026",`Invalid ${r} "${e.value}" in ${n}: expected ${c}`,e.span,this.replacePropFix(e,u,`Change ${r} to "${u}"`))}checkColourAndLengthProps(e,n,r=new Set){let i=new Set(["COLOR","BACKGROUND","FOCUSCOLOR","DOTCOLOR","DOTACTIVECOLOR","RESULTCOLOR","METACOLOR","TAGCOLOR","TAGBACKGROUND","BTNBACKGROUND","GLOW","ACTIVEBACKGROUND"]),a=new Set(["BORDER","BORDERLEFT","BORDERRIGHT","BORDERTOP","BORDERBOTTOM","BTNBORDER","TAGBORDER"]),s=new Set(["SIZE","WIDTH","HEIGHT","PADDING","PADDINGSMALL","MARGIN","MARGINTOP","MARGINBOTTOM","MARGINLEFT","MARGINRIGHT","RADIUS","GAP","LINEHEIGHT","LETTERSPACING","RATIOS","GUTTER","SPACING","SLIDEWIDTH","ICONSIZE","MINWIDTH","ANCHOROFFSET","INSET","BLUR","TRACKPAD","LABELSIZE","LIFT","MINHEIGHT","SIZESMALL","WIDTHSMALL","HEIGHTSMALL","ICONGAP"]);for(let o of e)r.has(o.name)||(i.has(o.name)?this.checkColourProp(o,n):a.has(o.name)?this.checkBorderProp(o,n):o.name==="SHADOW"?this.checkShadowProp(o,n):o.name==="OVERLAY"?this.checkOverlayProp(o,n):o.name==="STROKE"?this.checkStrokeProp(o,n):s.has(o.name)&&this.checkLengthProp(o,n))}checkLocalLink(e,n,r,i){let a=this.knownPages;if(a===void 0)return;let s=Zl(e,a.currentPage,a.authoritative);if(s===null)return;let o=new Set(a.paths.map(d=>Jl(d)));if(o.has(s)||o.has(`${s}.html`))return;let l=ne(s,[...o],4)??ne(`${s}.html`,[...o],4),c=(()=>{if(l===null)return null;let d=(a.currentPage??"").split("/").slice(0,-1).filter(h=>h!==""),p=l.split("/"),u=0;for(;u<d.length&&u<p.length-1&&d[u]===p[u];)u+=1;let f=d.length-u;return[...Array.from({length:f},()=>".."),...p.slice(u)].join("/")})();a.authoritative?this.reportError("KL3094",`Broken local link "${e}" in ${r}: "${s}" is not one of the project's pages (${[...o].join(", ")||"none"}). Fix the path or add the page to kelik.json "pages".`,n,c!==null&&i!==void 0?i(c):void 0):this.reportWarning("KL3095",`Local link "${e}" in ${r} could not be verified: "${s}" is not in the known page set for this compile. Compile the project (kelik build) to verify local links.`,n)}analyzePage(e){this.page=e,this.usedClasses=new Set,this.checkHead(e),this.checkStyle(e),this.checkStyles(e),this.checkBody(e),this.checkUnusedClasses(e),this.checkData(e),this.checkBusiness(e),this.checkInteractions(e),this.checkEffects(e),this.checkFonts(e),this.checkAccessibility(e),this.checkUnresolvedTokens(e)}checkAccessibility(e){let n={kind:"Program",specVersion:"",declaredVersion:null,page:e,span:e.span};this.diagnostics.push(..._s(n))}checkStyles(e){let n=e.styles;if(n===null)return;let r=new Map;for(let a of n.classes)/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(a.name)||this.reportError("KL3045",`Invalid class name "${a.name}": class names start with a letter and use letters, digits, "-" and "_"`,a.nameSpan),r.has(a.name)?this.reportError("KL3045",`Duplicate CLASS "${a.name}": each class name may be defined once per STYLES block`,a.nameSpan):r.set(a.name,a);let i=(a,s)=>{this.checkUnknownProps(a,qn,s),this.checkDuplicateProps(a,s),this.checkValueKinds(a,rt,s),this.checkStyleValues(a),this.checkLayoutStyleProps(a,s,null);let o=w(a,"CLASS");o!==void 0&&this.reportError("KL3010",`CLASS inside ${s}: classes compose with EXTENDS "base" on the CLASS line, not a nested CLASS prop`,o.span)};for(let a of n.classes){i(a.props,`CLASS "${a.name}"`);for(let[s,o]of Object.entries(a.variants))o&&i(o.props,`CLASS "${a.name}" ${s.toUpperCase()}`);if(a.extends!==void 0)if(r.has(a.extends)){let s=new Set([a.name]),o=a.extends;for(;o!==void 0;){if(s.has(o)){this.reportError("KL3044",`CLASS "${a.name}" has a cyclic EXTENDS chain (${[...s,o].join(" \u2192 ")})`,a.nameSpan);break}s.add(o),o=r.get(o)?.extends}}else{let s=ne(a.extends,[...r.keys()]);this.reportError("KL3044",`CLASS "${a.name}" EXTENDS unknown class "${a.extends}"${s?`: did you mean "${s}"?`:""}`,a.nameSpan,s?{description:`Change EXTENDS to "${s}"`,edits:[{line:a.nameSpan.line,column:a.nameSpan.endColumn,endLine:a.nameSpan.endLine,endColumn:a.nameSpan.endColumn+` EXTENDS "${a.extends}"`.length,newText:` EXTENDS "${s}"`}]}:void 0)}}}checkClassRefs(e,n){let r=w(e,"CLASS");if(r===void 0||typeof r.value!="string")return;let i=new Map((this.page?.styles?.classes??[]).map(l=>[l.name,l])),a=r.value.split(/\s+/).filter(Boolean),s=[],o=!1;for(let l of a)if(i.has(l))this.usedClasses.add(l),s.push(l);else{let c=ne(l,[...i.keys()]);this.reportError("KL3043",`Unknown class "${l}" on ${n}${c?`: did you mean "${c}"?`:": no STYLES block defines it"}`,r.valueSpan??r.span,c?{description:`Change CLASS to "${[...s,c,...a.slice(a.indexOf(l)+1)].join(" ")}"`,edits:[{line:(r.valueSpan??r.span).line,column:(r.valueSpan??r.span).column,endLine:(r.valueSpan??r.span).endLine,endColumn:(r.valueSpan??r.span).endColumn,newText:`"${[...s,c,...a.slice(a.indexOf(l)+1)].join(" ")}"`}]}:void 0),c&&(s.push(c),o=!0)}}checkUnusedClasses(e){let n=e.styles;if(n!==null)for(let r of n.classes)(r.span.file===void 0||r.span.file===e.span.file)&&!this.usedClasses.has(r.name)&&this.reportWarning("KL3046",`CLASS "${r.name}" is defined but never applied on this page: apply it with CLASS "${r.name}" or remove it`,r.nameSpan)}checkInteractions(e){let n={kind:"Program",specVersion:"",declaredVersion:null,page:e,span:e.span},r=_e(n),i=new Map;for(let l of r.ids){if(!Kn(l.id)){this.reportError("KL3048",`Invalid element ID "${l.id}": ids start with a letter and use letters, digits, "-" and "_"`,l.span);continue}let c=i.get(l.id);c?this.reportError("KL3047",`Duplicate element ID "${l.id}": ids must be unique per page (first declared on line ${c.span.line})`,l.span,{description:`Rename this ID to "${l.id}-2"`,edits:[{line:l.span.line,column:l.span.column,endLine:l.span.endLine,endColumn:l.span.endColumn,newText:`ID "${l.id}-2"`}]}):i.set(l.id,l)}let a=new Set;se(e.body?.children??[],l=>{if(l.kind==="Link"){let c=w(l.props,"URL");c&&typeof c.value=="string"&&c.value.startsWith("#")&&a.add(c.value.slice(1))}});let s=(l,c,d)=>{let p=l.kind==="Container"||l.kind==="Form"?l.props??[]:"props"in l?l.props:[],u=w(p,"ONCLICK");if(u!==void 0)if(l.kind!=="Button")this.reportError("KL3048",`ONCLICK belongs on a BUTTON, not ${l.kind.toUpperCase()}: use a BUTTON for interactions (links navigate)`,u.span);else{w(p,"ACTION")!==void 0&&this.reportError("KL3048","BUTTON has both ACTION and ONCLICK: keep one \u2014 ACTION for OPEN_CONTACT/SUBMIT_FORM, ONCLICK for spec 3.6 interactions",u.span);let m=typeof u.value=="string"?u.value:"",y=Ht(m);if(y===null)this.reportError("KL3048",`Invalid ONCLICK "${m}": expected "TOGGLE <id>", "SHOW <id>", "HIDE <id>", "OPEN <id>", "CLOSE <id>", "COPY <text>" or "SHARE"`,u.valueSpan??u.span,{description:'Use ONCLICK "TOGGLE <id>" with the ID of the element to show or hide',edits:[{line:(u.valueSpan??u.span).line,column:(u.valueSpan??u.span).column,endLine:(u.valueSpan??u.span).endLine,endColumn:(u.valueSpan??u.span).endColumn,newText:'"TOGGLE details"'}]});else if(Br.has(y.verb)){a.add(y.arg);let x=i.get(y.arg);if(x===void 0){let g=ne(y.arg,[...i.keys()]);this.reportError("KL3047",`ONCLICK ${y.verb} "${y.arg}" has no target: no element declares ID "${y.arg}"`,u.valueSpan??u.span,g===null?{description:`Add ID "${y.arg}" to the element this button controls`,edits:[]}:{description:`Change the target to "${g}"`,edits:[{line:(u.valueSpan??u.span).line,column:(u.valueSpan??u.span).column,endLine:(u.valueSpan??u.span).endLine,endColumn:(u.valueSpan??u.span).endColumn,newText:`"${y.verb} ${g}"`}]})}else(y.verb==="OPEN"||y.verb==="CLOSE")&&x.kind!=="modal"?this.reportError("KL3047",`ONCLICK ${y.verb} "${y.arg}" targets a ${x.kind}, not a MODAL: ${y.verb} only works on MODAL dialogs (use TOGGLE for panels)`,u.valueSpan??u.span):(y.verb==="TOGGLE"||y.verb==="SHOW"||y.verb==="HIDE")&&x.kind==="modal"&&this.reportError("KL3047",`ONCLICK ${y.verb} "${y.arg}" targets a MODAL: dialogs open with OPEN and close with CLOSE`,u.valueSpan??u.span)}}let f=w(p,"REVEAL");if(f!==void 0){let b=typeof f.value=="string"?f.value.trim().toLowerCase():"";if(!Fn.includes(b)){let m=ne(b,[...Fn])??"fade";this.reportError("KL3048",`Invalid REVEAL "${String(f.value)}": expected "fade", "slide" or "zoom"`,f.valueSpan??f.span,{description:`Change REVEAL to "${m}"`,edits:[{line:(f.valueSpan??f.span).line,column:(f.valueSpan??f.span).column,endLine:(f.valueSpan??f.span).endLine,endColumn:(f.valueSpan??f.span).endColumn,newText:`"${m}"`}]})}}let h=w(p,"SHOWIF");if(h!==void 0)if(!c)this.reportError("KL3048","SHOWIF outside a FORM: conditional visibility watches a form field, so it belongs on an INPUT or container inside a FORM",h.span);else{let b=typeof h.value=="string"?h.value:"",m=Gt(b);if(m===null)this.reportError("KL3048",`Invalid SHOWIF "${b}": expected "<field> EQUALS <value>", "<field> NOTEQUALS <value>", "<field> EMPTY" or "<field> NOTEMPTY"`,h.valueSpan??h.span);else if(!d.has(Ge(m.field))){let y=ne(Ge(m.field),[...d]);this.reportError("KL3047",`SHOWIF watches field "${m.field}", which is not an INPUT NAME in this FORM`,h.valueSpan??h.span,y===null?void 0:{description:`Watch "${y}" instead`,edits:[{line:(h.valueSpan??h.span).line,column:(h.valueSpan??h.span).column,endLine:(h.valueSpan??h.span).endLine,endColumn:(h.valueSpan??h.span).endColumn,newText:`"${y} ${m.op}${m.value?` ${m.value}`:""}"`}]})}}if(l.kind==="Playground"){l.presets.length===0&&this.reportError("KL3076",'PLAYGROUND has no PRESET blocks: add at least one PRESET "Label" block with a CODE sample',l.span);for(let y of l.presets)y.label.trim()===""&&this.reportError("KL3076",'PRESET has an empty label: name the preset, e.g. PRESET "Hello page"',y.labelSpan??y.span),y.code.trim()===""&&this.reportError("KL3076",`PRESET "${y.label}" has no CODE: add a CODE block with Kelik source`,y.span);let b=w(l.props,"COMPILER");b===void 0?this.reportError("KL3076",'PLAYGROUND has no COMPILER bundle: add COMPILER "kelik-compiler.js" (the in-browser compiler bundle URL)',l.span,{description:'Add COMPILER "kelik-compiler.js"',edits:[{line:l.span.line+1,column:5,endLine:l.span.line+1,endColumn:5,newText:`COMPILER "kelik-compiler.js"
    `}]}):(typeof b.value!="string"||!fn(b.value.trim()))&&this.reportError("KL3076",`Invalid COMPILER "${String(b.value)}": use a relative bundle path such as "kelik-compiler.js" or an https URL`,b.span);let m=w(l.props,"HEIGHT");m!==void 0&&(typeof m.value!="string"||!/^[0-9]+px$/.test(m.value.trim()))&&this.reportError("KL3076",`Invalid HEIGHT "${String(m.value)}": expected a px height such as "420px"`,m.span)}if(l.kind==="Tabs"){l.tabs.length===0&&this.reportError("KL3048",'TABS has no TAB panels: add at least one TAB "Label" block',l.span);let b=w(l.props,"ACTIVE");if(b!==void 0){let m=typeof b.value=="string"?parseInt(b.value,10):NaN;(!Number.isInteger(m)||m<1||m>l.tabs.length)&&this.reportError("KL3048",`TABS ACTIVE "${String(b.value)}" is out of range: this TABS has ${l.tabs.length} tab(s), ACTIVE is 1-based`,b.valueSpan??b.span)}for(let m of l.tabs)m.label.trim()===""&&this.reportError("KL3048","TAB has an empty label: every tab needs a label for its tab button",m.labelSpan??m.span)}if(l.kind==="Accordion"){l.items.length===0&&this.reportError("KL3048",'ACCORDION has no ITEM panels: add at least one ITEM "Title" block',l.span);let b=w(l.props,"OPEN");if(b!==void 0){let m=typeof b.value=="string"?parseInt(b.value,10):NaN;(!Number.isInteger(m)||m<1||m>l.items.length)&&this.reportError("KL3048",`ACCORDION OPEN "${String(b.value)}" is out of range: this ACCORDION has ${l.items.length} item(s), OPEN is 1-based`,b.valueSpan??b.span)}for(let m of l.items)m.title.trim()===""&&this.reportError("KL3048","ACCORDION ITEM has an empty title: every item needs a title for its header button",m.titleSpan??m.span)}if(l.kind==="Countdown"&&(qt(l.target)===null&&this.reportError("KL3048",`Invalid COUNTDOWN target "${l.target}": expected an ISO date or datetime such as "2027-01-01" or "2027-01-01T09:00"`,l.targetSpan??l.span,{description:'Use an ISO target such as "2027-01-01T09:00"',edits:[{line:(l.targetSpan??l.span).line,column:(l.targetSpan??l.span).column,endLine:(l.targetSpan??l.span).endLine,endColumn:(l.targetSpan??l.span).endColumn,newText:'"2027-01-01T09:00"'}]}),this.checkUnknownProps(l.props,new Set(["LABEL","DONE","CLASS"]),"COUNTDOWN")),l.kind==="OpenHours"){this.checkUnknownProps(l.props,new Set(["HOURS","OPEN","CLOSED","CLASS"]),"OPENHOURS");let b=w(l.props,"HOURS");b===void 0?this.reportError("KL3048",'OPENHOURS is missing HOURS: add HOURS "Mo-Fr 09:00-17:00; Su closed"',l.span,Yr(l.span,"HOURS","OPENHOURS")):(typeof b.value!="string"||Bs(b.value)===null)&&this.reportError("KL3048",`Invalid HOURS "${String(b.value)}": expected segments like "Mo-Fr 09:00-17:00; Sa 10:00-14:00; Su closed" (days Mo/Tu/We/Th/Fr/Sa/Su, 24-hour times)`,b.valueSpan??b.span)}l.kind==="Modal"&&this.checkUnknownProps(l.props,new Set([...qn,"TITLE","CLOSE"]),"MODAL")},o=(l,c,d)=>{for(let p of l){if(p.kind==="Form"){let u=new Set;se(p.children,f=>{if(f.kind==="Input"){let h=w(f.props,"NAME");h&&typeof h.value=="string"&&u.add(Ge(h.value))}}),s(p,c,d),o(p.children,!0,u);continue}if(s(p,c,d),p.kind==="Container"||p.kind==="Plugin"||p.kind==="Modal")o(p.children,c,d);else if(p.kind==="Tabs")for(let u of p.tabs)o(u.children,c,d);else if(p.kind==="Accordion")for(let u of p.items)o(u.children,c,d)}};o(e.body?.children??[],!1,new Set);for(let l of r.ids)a.has(l.id)||this.reportWarning("KL3049",l.kind==="modal"?`MODAL "${l.id}" is never opened: add a BUTTON with ONCLICK "OPEN ${l.id}"`:`Element ID "${l.id}" is never referenced: no ONCLICK or anchor link uses it`,l.span)}checkEffects(e){let n=[],r=(s,o)=>{for(let l of s){if(l.kind==="Effect"){(o===null||o.kind!=="Container"||!mt.has(o.tag))&&this.reportError("KL3105",`EFFECT ${l.effect||"\u2026"} has no host here: EFFECT lines decorate a SECTION, HEADER, FOOTER or DIV \u2014 move this line inside the container it should decorate`,l.span,{description:"Remove this EFFECT line",edits:[{line:l.span.line,column:1,endLine:l.span.endLine+1,endColumn:1,newText:""}]});continue}if(l.kind==="Container"){let c=Ui(l);mt.has(l.tag)&&c.length>0&&n.push({container:l,effects:c}),r(l.children,l)}else if(l.kind==="Form"||l.kind==="Modal"||l.kind==="Plugin"||l.kind==="Use")r(l.children,l);else if(l.kind==="Tabs")for(let c of l.tabs)r(c.children,l);else if(l.kind==="Accordion")for(let c of l.items)r(c.children,l)}};r(e.body?.children??[],null);let i=0,a=!1;for(let{container:s,effects:o}of n){let l=new Map;for(let p of o){let u=p.effect.trim().toUpperCase();if(!Rr.includes(u)){let m=ne(u.toLowerCase(),Rr.map(x=>x.toLowerCase())),y=m!==null&&p.effectSpan!==void 0?{description:`Change EFFECT ${p.effect} to EFFECT ${m.toUpperCase()}`,edits:[{line:p.effectSpan.line,column:p.effectSpan.column,endLine:p.effectSpan.endLine,endColumn:p.effectSpan.endColumn,newText:m.toUpperCase()}]}:void 0;this.reportError("KL3100",`Unknown effect "${p.effect}": EFFECT kinds are PARTICLES, REVEAL, PARALLAX and GRADIENT${m?` \u2014 did you mean ${m.toUpperCase()}?`:""}`,p.effectSpan??p.span,y);continue}let f=u;if(l.get(f)!==void 0){this.reportError("KL3106",`Duplicate EFFECT ${f} on this ${s.tag}: one EFFECT line per kind per container \u2014 merge the options into the first EFFECT ${f} line`,p.span,{description:`Remove this duplicate EFFECT ${f} line`,edits:[{line:p.span.line,column:1,endLine:p.span.endLine+1,endColumn:1,newText:""}]});continue}l.set(f,p);let b=Bi(p);if(b!==null){for(let m of b.issues)if(m.issue==="unknown-option"){let y=ne(m.prop.name.toLowerCase(),Mn[f].map(x=>x.toLowerCase()));this.reportError("KL3100",m.message,m.prop.span,{description:y?`Rename ${m.prop.name} to ${y.toUpperCase()}`:`Remove the ${m.prop.name} option`,edits:[y?{line:m.prop.span.line,column:m.prop.span.column,endLine:m.prop.span.line,endColumn:m.prop.span.column+m.prop.name.length,newText:y.toUpperCase()}:{line:m.prop.span.line,column:Math.max(1,m.prop.span.column-1),endLine:m.prop.span.endLine,endColumn:m.prop.span.endColumn,newText:""}]})}else if(m.issue==="duplicate-option")this.reportError("KL3100",m.message,m.prop.span,{description:`Remove the duplicate ${m.prop.name} option`,edits:[{line:m.prop.span.line,column:Math.max(1,m.prop.span.column-1),endLine:m.prop.span.endLine,endColumn:m.prop.span.endColumn,newText:""}]});else if(m.issue==="relaxed-without-reason")this.reportError("KL3104",m.message,m.prop.span,{description:'Add a reason: RELAXED "reason"',edits:[{line:m.prop.span.line,column:m.prop.span.column,endLine:m.prop.span.endLine,endColumn:m.prop.span.endColumn,newText:'RELAXED "reason"'}]});else{let y,x=m.prop.name.toUpperCase();if((x==="COLOR"||x==="FROM"||x==="TO")&&typeof m.prop.value=="string"){if($e(m.prop.value.trim()))continue;let g=pt(m.prop.value)??"#FFFFFF";y=this.replacePropFix(m.prop,g,`Change ${x} to "${g}"`)}else if(x==="SPEED"&&typeof m.prop.value=="string"){let g=ne(m.prop.value.trim().toLowerCase(),["slow","normal","fast"])??"normal";y=this.replacePropFix(m.prop,g,`Change SPEED to "${g}"`)}else x==="COUNT"?y=this.replacePropFix(m.prop,"90",'Change COUNT to "90"'):x==="STAGGER"?y=this.replacePropFix(m.prop,"90",'Change STAGGER to "90"'):x==="DEPTH"?y=this.replacePropFix(m.prop,"0.3",'Change DEPTH to "0.3"'):x==="ANGLE"&&(y=this.replacePropFix(m.prop,"135",'Change ANGLE to "135"'));this.reportError("KL3101",m.message,m.prop.span,y)}for(let m of["COLOR","FROM","TO"]){let y=w(p.props,m);if(y===void 0||typeof y.value!="string"||y.value.trim()===""||!Mn[f].includes(m)||$e(y.value.trim()))continue;let x=pt(y.value)??"#FFFFFF";this.reportError("KL3101",`Invalid ${f} ${m} "${y.value}": expected a CSS colour such as "#FFFFFF" (#RGB, #RRGGBB, rgb()/hsl() with valid components, or a named colour)`,y.span,this.replacePropFix(y,x,`Change ${m} to "${x}"`))}if(b.particles){let m=b.particles;i+=m.count;let y=m.count>pn,x=i>$i;if(y||x){let g=y?`PARTICLES COUNT "${m.count}" exceeds the particle budget of ${pn} per effect`:`this page's particle total (${i}) exceeds the page particle budget of ${$i}`;if(m.relaxed)this.reportWarning("KL3103",`${g}, explicitly relaxed: "${m.relaxed}" (recorded in the proof record)`,p.span);else if(y||!a){a=!0;let T=w(p.props,"COUNT");this.reportError("KL3102",`${g}: lower COUNT to "${pn}" or record an explicit exception with RELAXED "why this page needs more particles"`,T?.span??p.span,T?this.replacePropFix(T,String(pn),`Change COUNT to "${pn}"`):void 0)}}}}}let c=ct(s),d=w(s.props??[],"BACKGROUNDIMAGE")!==void 0||this.styleRuleProp(s.tag,"BACKGROUNDIMAGE")!==void 0;if(c.parallax&&!d&&!c.gradient&&!c.particles){let p=o.find(u=>u.effect.toUpperCase()==="PARALLAX");this.reportWarning("KL3107",`PARALLAX on this ${s.tag} has nothing to move: add a BACKGROUNDIMAGE, an EFFECT GRADIENT or an EFFECT PARTICLES layer for it to lag`,p?.span??s.span)}if(c.gradient&&d){let p=o.find(u=>u.effect.toUpperCase()==="GRADIENT");this.reportWarning("KL3107",`GRADIENT on this ${s.tag} sits behind its BACKGROUNDIMAGE and will not be seen: remove the BACKGROUNDIMAGE or the EFFECT GRADIENT`,p?.span??s.span)}if(c.reveal&&gt(s).length===0){let p=o.find(u=>u.effect.toUpperCase()==="REVEAL");this.reportWarning("KL3107",`REVEAL on this ${s.tag} has no children to reveal: add content children, or remove the EFFECT REVEAL line`,p?.span??s.span)}if(c.gradient){let p=this.effectiveTextColour(e,s);if(p!==null){let u=o.find(f=>f.effect.toUpperCase()==="GRADIENT");for(let f of["FROM","TO"]){let h=f==="FROM"?c.gradient.from:c.gradient.to,b=Le(p,h);if(b!==null&&b<4.5){let m=u?w(u.props,f):void 0,y=this.passingShade(h,p);this.reportError("KL3108",`GRADIENT ${f} "${h}" drops this ${s.tag}'s text (${p}) to ${b}:1 contrast \u2014 below the WCAG AA 4.5:1 the proof guarantees: pick a stop that keeps the text readable`,m?.span??u?.span??s.span,m&&y!==null?this.replacePropFix(m,y,`Change ${f} to "${y}" (passes AA against ${p})`):void 0)}}}}}}effectiveTextColour(e,n){let r=l=>typeof l=="string"&&$e(l.trim())?l.trim():null,i=r(w(n.props??[],"COLOR")?.value);if(i!==null)return i;let a=(w(n.props??[],"CLASS")?.value??"").split(/\s+/).filter(Boolean);if(a.length>0&&e.styles){let l=new Map(e.styles.classes.map(d=>[d.name,d])),c=(d,p)=>{if(p.has(d))return null;let u=l.get(d);if(!u)return null;let f=r(w(u.props,"COLOR")?.value);return f!==null?f:u.extends?c(u.extends,new Set([...p,d])):null};for(let d=a.length-1;d>=0;d--){let p=c(a[d],new Set);if(p!==null)return p}}let s=r(this.styleRuleProp(n.tag,"COLOR")?.value);if(s!==null)return s;let o=r(w(e.style?.props??[],"COLOR")?.value);return o!==null?o:"#1A1A1A"}passingShade(e,n){let r=/^#([0-9a-fA-F]{6})$/.exec(e.trim()),i=r?[0,2,4].map(o=>parseInt(r[1].slice(o,o+2),16)):null;if(i===null)return null;let a=o=>`#${o.map(l=>Math.min(255,Math.max(0,Math.round(l))).toString(16).padStart(2,"0")).join("")}`.toUpperCase(),s=Le(n,e)??0;for(let o of[.85,.7,.55,.4,.25,.12,0]){let l=a(i.map(d=>d*o));if((Le(n,l)??0)>=4.5)return l;let c=a(i.map(d=>d+(255-d)*(1-o)));if((Le(n,c)??0)>=4.5)return c}return s>=4.5?e:null}checkFonts(e){for(let n of e.fonts){this.checkUnknownProps(n.props,new Set(["SOURCE","WEIGHT","STYLE","DISPLAY"]),"FONT"),this.checkDuplicateProps(n.props,"FONT");let r=w(n.props,"SOURCE");if(r===void 0){this.reportError("KL3055",`FONT "${n.family}" is missing SOURCE: add SOURCE "fonts/${n.family.toLowerCase().replace(/\s+/g,"-")}.woff2" or SOURCE "google:${n.family}"`,n.span,Yr(n.span,"SOURCE","FONT"));continue}let i={family:n.family,source:typeof r.value=="string"?r.value:"",weight:(()=>{let o=w(n.props,"WEIGHT");return o&&typeof o.value=="string"?o.value:void 0})(),style:(()=>{let o=w(n.props,"STYLE");return o&&typeof o.value=="string"?o.value:void 0})(),display:(()=>{let o=w(n.props,"DISPLAY");return o&&typeof o.value=="string"?o.value:void 0})()},a=Ks(i);a!==null&&this.reportError("KL3055",`Invalid FONT "${n.family}": ${a}`,r.valueSpan??n.span);let s=w(n.props,"STYLE");s&&typeof s.value=="string"&&!["normal","italic"].includes(s.value.trim().toLowerCase())&&this.reportError("KL3055",`Invalid FONT STYLE "${s.value}": expected "normal" or "italic"`,s.valueSpan??s.span)}}checkUnresolvedTokens(e){let n=r=>{for(let i of r??[])i.token!==void 0&&i.value===""&&this.reportError("KL3056",`Design token "${i.token}" for ${i.name} was not resolved: define it in kelik.json "tokens" and compile through a project build`,i.valueSpan??i.span)};n(e.head?.props),n(e.style?.props);for(let r of e.style?.rules??[])n(r.props);n(e.business?.props),n(e.account?.props);for(let r of e.data)n(r.props);se(e.body?.children??[],r=>{"props"in r&&n(r.props)})}checkUnknownProps(e,n,r){for(let i of e)n.has(i.name)||this.reportWarning("KL3006",`Unknown property ${i.name} in ${r}`,i.span)}checkDuplicateProps(e,n){let r=new Set;for(let i of e)r.has(i.name)?this.reportWarning("KL3007",`Duplicate property ${i.name} in ${n}: the first value wins`,i.span):r.add(i.name)}checkUrlProp(e,n){if(e!==void 0&&(typeof e.value!="string"||!fn(e.value))){let r=typeof e.value=="string"?e.value.replace(/[\u0000-\u0020\u007f]/g,""):"",i=/^javascript:/i.test(r)?{description:`Replace the unsafe ${e.name} URL with "#"`,edits:[{line:e.span.line,column:e.span.column,endLine:e.span.endLine,endColumn:e.span.endColumn,newText:`${e.name} "#"`}]}:void 0;this.reportError("KL3003",`Invalid URL in ${n} ${e.name}: only http:, https:, mailto:, tel: or relative URLs are allowed`,e.span,i)}}checkHead(e){let n=e.head;if(n===null){this.reportWarning("KL3009","Missing TITLE: the page has no HEAD block",e.span);return}this.checkUnknownProps(n.props,Al,"HEAD"),this.checkDuplicateProps(n.props,"HEAD"),this.checkValueKinds(n.props,In,"HEAD");let r=w(n.props,"BUDGET");r!==void 0&&typeof r.value=="string"&&!(r.value.trim()===""&&r.relaxed!==void 0)&&Oi(r.value)===null&&this.reportError("KL3021",`Invalid BUDGET "${r.value}": expected a size such as "20KB", "1500B" or "1.5MB" (decimal units: 1KB = 1000 bytes; KiB/MiB are binary)`,r.span,{description:'Change BUDGET to "20KB"',edits:[{line:r.span.line,column:r.span.column,endLine:r.span.endLine,endColumn:r.span.endColumn,newText:'BUDGET "20KB"'}]});let i=w(n.props,"REQUESTS");if(i!==void 0&&typeof i.value=="string"&&!(i.value.trim()===""&&i.relaxed!==void 0)&&Ii(i.value)===null){let l=/^\s*(\d+)\s*[a-zA-Z]*\s*$/.exec(i.value),c=l!==null?l[1]:"3";this.reportError("KL3087",`Invalid REQUESTS "${i.value}": expected a whole number of external requests such as "3" (distinct http(s) image/video URLs the page loads)`,i.span,{description:`Change REQUESTS to "${c}"`,edits:[{line:i.span.line,column:i.span.column,endLine:i.span.endLine,endColumn:i.span.endColumn,newText:`REQUESTS "${c}"`}]})}for(let o of["BUDGET","REQUESTS"]){let l=w(n.props,o);if(l!==void 0&&l.relaxed!==void 0&&l.relaxed.trim()===""){let c=typeof l.value=="string"&&l.value.trim()!==""?` "${l.value}"`:"";this.reportError("KL3088",`${o} RELAXED needs a reason: the reason is recorded in the proof record so a reviewer can see why this page may exceed its budget. Write ${o}${c} RELAXED "why this page needs more room".`,l.span,{description:`Add a reason: ${o}${c} RELAXED "reason"`,edits:[{line:l.span.line,column:l.span.column,endLine:l.span.endLine,endColumn:l.span.endColumn,newText:`${o}${c} RELAXED "reason"`}]})}}let a=w(n.props,"TARGET");if(a!==void 0&&typeof a.value=="string"&&!hr.includes(a.value.trim().toLowerCase())){let o=ne(a.value.trim().toLowerCase(),hr)??"html";this.reportError("KL3024",`Invalid TARGET "${a.value}": expected "html" or "canvas" (the CLI --target flag overrides TARGET; with neither, the target is "html")`,a.span,{description:`Change TARGET to "${o}"`,edits:[{line:a.span.line,column:a.span.column,endLine:a.span.endLine,endColumn:a.span.endColumn,newText:`TARGET "${o}"`}]})}w(n.props,"TITLE")===void 0&&this.reportWarning("KL3009","Missing TITLE in HEAD",n.span);let s=w(n.props,"ANALYTICS");s!==void 0&&(typeof s.value!="string"||!/^G-[A-Z0-9]{4,}$/i.test(s.value.trim()))&&this.reportError("KL3042",`Invalid ANALYTICS "${String(s.value)}": expected a Google Analytics 4 measurement ID such as "G-ABC123XYZ"`,s.span);for(let o of["CANONICAL","OGIMAGE"]){let l=w(n.props,o);l!==void 0&&(typeof l.value!="string"||!/^https:\/\/[^\s"<>]+$/i.test(l.value.trim()))&&this.reportError("KL3042",`Invalid ${o} "${String(l.value)}": expected an absolute https URL such as "https://example.com/page.html"`,l.span)}}checkBusiness(e){let n=e.business;if(n===null)return;let r=new Set(Pn.map(c=>c.name));this.checkUnknownProps(n.props,r,"BUSINESS"),this.checkDuplicateProps(n.props,"BUSINESS"),this.checkValueKinds(n.props,Pn,"BUSINESS");let i=w(n.props,"NAME");(i===void 0||typeof i.value!="string"||i.value.trim()==="")&&this.reportError("KL3042","BUSINESS needs a NAME: schema.org LocalBusiness data without a name is useless to search engines",n.span,{description:'Add NAME "Your Business" to the BUSINESS block',edits:[{line:n.span.line,column:n.span.column,endLine:n.span.endLine,endColumn:n.span.endColumn,newText:`BUSINESS
    NAME "Your Business"`}]});let a=w(n.props,"TYPE");if(a!==void 0&&(typeof a.value!="string"||!Rn.includes(a.value.trim()))){let c=typeof a.value=="string"?ne(a.value.trim(),Rn)??"LocalBusiness":"LocalBusiness";this.reportError("KL3042",`Invalid BUSINESS TYPE "${String(a.value)}": expected a schema.org business type such as "LocalBusiness" or "DrivingSchool"`,a.span,{description:`Change TYPE to "${c}"`,edits:[{line:a.span.line,column:a.span.column,endLine:a.span.endLine,endColumn:a.span.endColumn,newText:`TYPE "${c}"`}]})}let s=w(n.props,"PHONE");s!==void 0&&(typeof s.value!="string"||!/^\+?[0-9][0-9 ()-]{5,}$/.test(s.value.trim()))&&this.reportError("KL3042",`Invalid BUSINESS PHONE "${String(s.value)}": expected a phone number such as "+447729820644"`,s.span);let o=w(n.props,"EMAIL");o!==void 0&&(typeof o.value!="string"||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(o.value.trim()))&&this.reportError("KL3042",`Invalid BUSINESS EMAIL "${String(o.value)}": expected an email address`,o.span);let l=w(n.props,"HOURS");l!==void 0&&(typeof l.value!="string"||!/^(Mo|Tu|We|Th|Fr|Sa|Su)(-(Mo|Tu|We|Th|Fr|Sa|Su))? \d{2}:\d{2}-\d{2}:\d{2}(, ?(Mo|Tu|We|Th|Fr|Sa|Su)(-(Mo|Tu|We|Th|Fr|Sa|Su))? \d{2}:\d{2}-\d{2}:\d{2})*$/.test(l.value.trim()))&&this.reportError("KL3042",`Invalid BUSINESS HOURS "${String(l.value)}": expected schema.org shorthand such as "Mo-Fr 08:00-20:00"`,l.span),this.checkUrlProp(w(n.props,"URL"),"BUSINESS")}checkForm(e){let n=e.props??[],r=new Set([...Dn.map(g=>g.name),...rt.map(g=>g.name)]);this.checkUnknownProps(n,r,"FORM"),this.checkDuplicateProps(n.filter(g=>g.name!=="DESTINATION"),"FORM"),this.checkValueKinds(n,Dn,"FORM"),this.checkColourAndLengthProps(n,"FORM");let i=w(n,"ACTION"),a=w(n,"KEY"),s=[];se(e.children,g=>{g.kind==="Input"&&s.push(g)});let o=s.length,l=n.filter(g=>g.name==="DESTINATION"),c=s.some(g=>w(g.props,"SEND")!==void 0),d=l.length>0||c,p=g=>{let T=g.trim();if(T.toLowerCase()==="web3forms")return!0;try{let L=new URL(T);return L.protocol==="https:"||L.protocol==="http:"&&["localhost","127.0.0.1","[::1]"].includes(L.hostname)}catch{return!1}},u=new Map;for(let g of l){let T=typeof g.arg=="string"?g.arg:"",L=typeof g.value=="string"?g.value:"";if(!/^[a-z][a-z0-9-]*$/.test(T)){let C=_r(T)||"destination";this.reportError("KL3091",`Invalid DESTINATION name "${T}": destination names are lowercase slugs such as "crm" or "email-inbox" (SEND refers to them by name)`,g.span,{description:`Rename the destination to "${C}" (update SEND lines too)`,edits:[{line:g.span.line,column:g.span.column,endLine:g.span.endLine,endColumn:g.span.endColumn,newText:`DESTINATION "${C}" "${L}"`}]});continue}if(T==="action"){this.reportError("KL3091",`DESTINATION "action" is reserved: the ACTION endpoint is already the implicit destination "action". Rename this destination, e.g. DESTINATION "main" "${L}".`,g.span,{description:'Rename the destination to "main" (update SEND lines too)',edits:[{line:g.span.line,column:g.span.column,endLine:g.span.endLine,endColumn:g.span.endColumn,newText:`DESTINATION "main" "${L}"`}]});continue}if(u.has(T)){this.reportError("KL3091",`Duplicate DESTINATION "${T}": each destination name may be declared once per FORM`,g.span,{description:`Remove the duplicate DESTINATION "${T}" line`,edits:[{line:g.span.line,column:1,endLine:g.span.line+1,endColumn:1,newText:""}]});continue}if(!p(L)){let C=/^http:\/\//i.test(L.trim())?L.trim().replace(/^http:\/\//i,"https://"):"web3forms";this.reportError("KL3091",`Invalid DESTINATION "${T}" endpoint "${L}": expected "web3forms" or an https:// endpoint URL (http://localhost is allowed for local testing)`,g.valueSpan??g.span,{description:`Change the "${T}" endpoint to "${C}"`,edits:[{line:g.span.line,column:g.span.column,endLine:g.span.endLine,endColumn:g.span.endColumn,newText:`DESTINATION "${T}" "${C}"`}]});continue}u.set(T,g)}let f=new Set(u.keys());if(i!==void 0&&f.add("action"),d){let g=[...u.keys()][0]??(i!==void 0?"action":l[0]?.arg??"action"),T=new Set;for(let L of s){let C=w(L.props,"SEND"),O=w(L.props,"NAME"),$=O!==void 0&&typeof O.value=="string"&&O.value.trim()!==""?O.value.trim():"field";if(C===void 0||typeof C.value!="string"||C.value.trim()===""){this.reportError("KL3089",`INPUT "${$}" is collected but flows to no declared destination: this FORM declares DESTINATIONs, so every field must name where it goes. Add SEND "${g}" (comma-separate several, e.g. SEND "crm,email").`,C?.span??L.span,C===void 0?{description:`Add SEND "${g}" to INPUT "${$}"`,edits:[{line:L.span.line+1,column:1,endLine:L.span.line+1,endColumn:1,newText:`        SEND "${g}"
`}]}:this.replacePropFix(C,g,`Send "${$}" to "${g}"`));continue}let H=C.value.split(",").map(R=>R.trim()).filter(R=>R!=="");if(H.length===0){this.reportError("KL3089",`INPUT "${$}" has an empty SEND: name at least one declared destination, e.g. SEND "${g}"`,C.span,this.replacePropFix(C,g,`Send "${$}" to "${g}"`));continue}for(let R of H){if(f.has(R)){T.add(R);continue}let G=ne(R,[...f])??g;this.reportError("KL3090",`INPUT "${$}" SENDs to "${R}", which this FORM does not declare: declared destinations are ${[...f].map(ee=>`"${ee}"`).join(", ")||"none"}. Declare DESTINATION "${R}" "https://\u2026" or fix the SEND name.`,C.span,this.replacePropFix(C,H.map(ee=>ee===R?G:ee).join(","),`Send "${$}" to "${G}" instead`))}}for(let[L,C]of u)T.has(L)||this.reportWarning("KL3092",`DESTINATION "${L}" receives no fields: no INPUT SENDs to it. Add SEND "${L}" to a field, or remove the DESTINATION.`,C.span)}let h=typeof a?.value=="string"?a.value.trim():"",b=h!==""&&!/^(replace|your_|placeholder|changeme)/i.test(h),m=[...u.values()].some(g=>typeof g.value=="string"&&g.value.trim().toLowerCase()==="web3forms");if(i===void 0){if(l.length===0){this.reportWarning("KL3041",'FORM has no ACTION: it does not deliver enquiries anywhere. Add ACTION "web3forms" (with a KEY) or an https endpoint so submissions reach an inbox',e.span),a!==void 0&&this.reportWarning("KL3041",'KEY without ACTION "web3forms" has no effect: add ACTION "web3forms" or remove the KEY',a.span);return}m&&!b&&this.reportWarning("KL3041",'Web3Forms form has no usable KEY: set KEY "\u2026" in the FORM or "forms.web3formsKey" in kelik.json \u2014 until then the form refuses to send instead of pretending to deliver',(a??l[0]).span),a!==void 0&&!m&&this.reportWarning("KL3041",'KEY is only used with a "web3forms" destination: no declared destination receives the key',a.span),o===0&&this.reportWarning("KL3041","FORM with DESTINATIONs has no INPUT fields: there is nothing to submit",e.span);return}if(typeof i.value!="string"){this.reportError("KL3041",'FORM ACTION must be "web3forms" or an https endpoint URL',i.span);return}let y=i.value.trim();if(y.toLowerCase()==="web3forms")b||this.reportWarning("KL3041",'Web3Forms form has no usable KEY: set KEY "\u2026" in the FORM or "forms.web3formsKey" in kelik.json \u2014 until then the form refuses to send instead of pretending to deliver',(a??i).span);else{if(!p(y)){this.reportError("KL3041",`Invalid FORM ACTION "${y}": expected "web3forms" or an https:// endpoint URL (http://localhost is allowed for local testing)`,i.span);return}a!==void 0&&!m&&this.reportWarning("KL3041",'KEY is only used with ACTION "web3forms": this endpoint receives no key',a.span)}o===0&&this.reportWarning("KL3041","FORM with ACTION has no INPUT fields: there is nothing to submit",e.span)}checkStyle(e){let n=e.style;if(n===null)return;this.checkUnknownProps(n.props,qn,"STYLE"),this.checkDuplicateProps(n.props,"STYLE"),this.checkValueKinds(n.props,rt,"STYLE"),this.checkStyleValues(n.props),this.checkLayoutStyleProps(n.props,"STYLE",null);let r=w(n.props,"WIDTH");if(r!==void 0&&typeof r.value=="string"&&zs(r.value)===null){let i=Ze(r.value,["px"]),a=i!==null&&zs(i)!==null?i:"1100px";this.reportError("KL3026",`Invalid STYLE WIDTH "${r.value}": the page-level WIDTH sets the content column and must be a px value between 480px and 1600px (default 860px)`,r.span,{description:`Change WIDTH to "${a}"`,edits:[{line:r.span.line,column:r.span.column,endLine:r.span.endLine,endColumn:r.span.endColumn,newText:`WIDTH "${a}"`}]})}for(let i of n.rules){let a=i.selector.toUpperCase();Cl.has(a)||this.reportError("KL3001",`Unknown style selector "${i.selector}": expected an element keyword such as BUTTON, H1 or SECTION`,i.span),this.checkUnknownProps(i.props,qn,`STYLE ${a}`),this.checkDuplicateProps(i.props,`STYLE ${a}`),this.checkValueKinds(i.props,rt,`STYLE ${a}`),this.checkStyleValues(i.props),this.checkLayoutStyleProps(i.props,`STYLE ${a}`,a)}}checkLayoutStyleProps(e,n,r){this.checkColourAndLengthProps(e,n,n==="STYLE"?new Set(["WIDTH"]):new Set);let i=(l,c)=>{let d=w(e,l);if(d===void 0||typeof d.value!="string")return;let p=d.value.trim().toLowerCase();if(!c.includes(p)){let u=ne(p,[...c]);this.reportError("KL3010",`Invalid ${l} "${d.value}" in ${n}: expected one of ${c.join(", ")}`,d.span,u===null?void 0:{description:`Change ${l} to "${u}"`,edits:[{line:d.span.line,column:d.span.column,endLine:d.span.endLine,endColumn:d.span.endColumn,newText:`${l} "${u}"`}]})}};i("TRANSFORM",Ei),i("STICKY",["true","false"]),i("VALIGN",["top","center","bottom"]),i("JUSTIFY",["start","space-between"]),i("ANCHOR",["bottom","top"]),i("MARKER",["bullet","check"]),i("WRAP",["true","false"]),i("FULL",["true","false"]),i("FONTSTYLE",["italic","normal"]),i("NOWRAP",["true","false"]),i("UNDERLINE",["true","false"]),i("ELLIPSIS",["true","false"]),i("DISABLED",["true","false"]),i("OVERFLOW",["hidden","visible"]),i("HIDE",["small","mid"]),i("BGSIZE",["cover","contain"]);let a=w(e,"STICKY");a!==void 0&&r!==null&&r!=="HEADER"&&this.reportWarning("KL3025",`STICKY in ${n}: only HEADER can stick to the top of the viewport; the property is ignored here`,a.span);let s=w(e,"VISIBLE");if(s!==void 0&&typeof s.value=="string"){let l=Number(s.value.trim());(!Number.isInteger(l)||l<1||l>4)&&this.reportError("KL3010",`Invalid VISIBLE "${s.value}" in ${n}: expected "1", "2", "3" or "4" (slides shown at once on wide screens)`,s.span)}for(let l of["POSITIONMID","POSITIONSMALL"]){let c=w(e,l);c!==void 0&&typeof c.value=="string"&&!/^[0-9.]+%\s+[0-9.]+%$/.test(c.value.trim())&&this.reportError("KL3026",`Invalid ${l} "${c.value}" in ${n}: expected percentages such as "50% 58%"`,c.span)}let o=w(e,"BGPOSITION");if(o!==void 0&&typeof o.value=="string"){let l=o.value.trim();/^[0-9.]+%\s+[0-9.]+%$/.test(l)||/^(top|center|bottom)$/i.test(l)||this.reportError("KL3026",`Invalid BGPOSITION "${o.value}" in ${n}: expected percentages such as "50% 30%" or "top", "center", "bottom"`,o.span)}this.checkUrlProp(w(e,"BACKGROUNDIMAGE"),n)}checkStyleValues(e){for(let n of e){if(typeof n.value!="string")continue;let r=n.value;(/[<>{};]/.test(r)||/url\s*\(/i.test(r)||/expression\s*\(/i.test(r))&&this.reportError("KL3019",`Invalid style value for ${n.name}: values must not contain < > { } ; url( or expression(`,n.span)}}checkValueKinds(e,n,r){let i=new Map(n.map(a=>[a.name,a]));for(let a of e){let s=i.get(a.name);if(s===void 0)continue;let o=typeof a.value=="boolean";s.type==="boolean"!==o&&this.reportError("KL3010",`Property ${a.name} in ${r} expects a ${s.type} value`,a.span)}}checkBody(e){let n=e.body;if(n===null){this.reportError("KL3012","Missing BODY block: a page must have a BODY",e.span);return}n.children.length===0&&this.reportWarning("KL3012","Empty BODY block: the page renders no content",n.span);let r=new Map;this.pageHasForm=!1,se(n.children,i=>{i.kind==="Form"&&(this.pageHasForm=!0)}),this.walkNodes(n.children,{inList:!1,inForm:!1,inRow:!1,inTable:!1,inSidebar:!1,inCarousel:!1,topLevel:!0},r)}static jwtRole(e){let n=Ve.JWT_RE.exec(e);if(!n)return null;try{let r=n[0].split(".")[1],i=Buffer.from(r.replace(/-/g,"+").replace(/_/g,"/"),"base64").toString("utf8"),a=JSON.parse(i);return typeof a.role=="string"?a.role:null}catch{return null}}scanForSecrets(e){let n=(i,a,s)=>{if(Ve.SUPABASE_SECRET_RE.test(i)||Ve.jwtRole(i)==="service_role"){this.reportError("KL3030","This looks like a Supabase secret (service-role) key. Secret keys bypass row-level security and must never appear in Kelik source \u2014 they would be published with the page and give every visitor full database access. Use the anon (public) key in ANONKEY instead, and rotate this secret key in the Supabase dashboard now: it must be treated as exposed.",s??a,s===void 0?void 0:{description:"Replace the secret key with a placeholder (then rotate the real key in Supabase)",edits:[{line:s.line,column:s.column,endLine:s.endLine,endColumn:s.endColumn,newText:'"YOUR_ANON_KEY"'}]});return}Ve.TOKEN_RE.test(i)&&this.reportError("KL3030","This looks like a GitHub token. Tokens must never appear in Kelik source \u2014 they would be published with the page. Enter the token at runtime on the sign-in bar instead, and revoke this token on GitHub now: it must be treated as exposed.",s??a,s===void 0?void 0:{description:"Replace the token with a placeholder (then revoke the real token on GitHub)",edits:[{line:s.line,column:s.column,endLine:s.endLine,endColumn:s.endColumn,newText:'"YOUR_TOKEN"'}]})},r=i=>{for(let a of i){if(a.name==="TOKEN"){this.reportError("KL3030","A TOKEN property would publish a credential with the page. Remove it \u2014 GitHub tokens are entered at runtime on the sign-in bar and stored only in the visitor's browser, encrypted with their password.",a.span,{description:"Remove the TOKEN property",edits:[{line:a.span.line,column:1,endLine:a.span.line+1,endColumn:1,newText:""}]});continue}typeof a.value=="string"&&n(a.value,a.span,a.valueSpan)}};r(e.head?.props??[]),r(e.style?.props??[]);for(let i of e.style?.rules??[])r(i.props);r(e.account?.props??[]);for(let i of e.data)r(i.props),i.repo!==null&&n(i.repo,i.span,i.repoSpan),i.supabaseUrl!==null&&n(i.supabaseUrl,i.span,i.supabaseSpan);for(let i of e.actions)r(i.props);for(let i of e.payments){r(i.props);for(let a of i.links)n(a.url,a.span)}if(e.script!==null)for(let i of e.script.lines)n(i,e.script.span);e.body!==null&&se(e.body.children,i=>{i.kind==="Leaf"&&n(i.text,i.span,i.textSpan),i.kind==="Form"&&i.title!==null&&n(i.title,i.span),i.kind==="Plugin"&&i.text!==null&&n(i.text,i.span),"props"in i&&i.props&&r(i.props)})}effectiveSubmit(e,n){let r=w(e.props,"SUBMIT");if(r!==void 0&&typeof r.value=="string")return r.value.trim().toLowerCase();let i=n?w(n.props,"SUBMIT"):void 0;return i!==void 0&&typeof i.value=="string"?i.value.trim().toLowerCase():"direct"}checkSubmitProp(e,n){if(e===void 0)return;let r=typeof e.value=="string"?e.value.trim().toLowerCase():"";if(Qt.includes(r))return;let i=ne(r,Qt);this.reportError("KL3036",`Invalid SUBMIT "${String(e.value)}" in ${n}: expected "direct" (write the record, sign-in required), "pr" (GitHub backend: open a Pull Request for the owner to merge) or "queue" (Supabase backend: insert as pending for the owner to approve)`,e.span,i===null?void 0:{description:`Change SUBMIT to "${i}"`,edits:[{line:e.span.line,column:e.span.column,endLine:e.span.endLine,endColumn:e.span.endColumn,newText:`SUBMIT "${i}"`}]})}checkData(e){this.scanForSecrets(e);let n=e.data,r=[];if(e.body!==null&&se(e.body.children,o=>{(o.kind==="DataTable"||o.kind==="DataForm"||o.kind==="DataStats")&&r.push(o)}),n.length===0&&r.length===0&&e.account===null&&e.actions.length===0&&e.payments.length===0&&e.functions.length===0&&e.triggers.length===0&&e.schedules.length===0&&e.apis.length===0)return;let i=null;if(e.account!==null){this.checkUnknownProps(e.account.props,new Set(["LOGIN"]),"ACCOUNT"),this.checkDuplicateProps(e.account.props,"ACCOUNT");let o=w(e.account.props,"LOGIN");o===void 0?this.reportError("KL3035",'ACCOUNT block has no LOGIN: add LOGIN "github"',e.account.span,{description:'Add LOGIN "github" to ACCOUNT',edits:[{line:e.account.span.line+1,column:1,endLine:e.account.span.line+1,endColumn:1,newText:`        LOGIN "github"
`}]}):typeof o.value!="string"||!mr.includes(o.value.trim().toLowerCase())?this.reportError("KL3035",`Invalid LOGIN "${String(o.value)}" in ACCOUNT: supported sign-ins are "github" (GitHub backend), "supabase" (Supabase backend) and "api" (MySQL/PostgreSQL generated-API backends)`,o.span,{description:'Change LOGIN to "github"',edits:[{line:o.span.line,column:o.span.column,endLine:o.span.endLine,endColumn:o.span.endColumn,newText:'LOGIN "github"'}]}):i=o.value.trim().toLowerCase(),n.length===0&&r.length===0&&this.reportWarning("KL3035","ACCOUNT declares GitHub sign-in but the page has no DATA table: the sign-in bar will never appear",e.account.span)}let a=new Map;for(let o of n){if(!/^[a-z][a-z0-9-]*$/.test(o.name)){let g=_r(o.name)||"table";this.reportError("KL3031",`Invalid DATA table name "${o.name}": table names become file names (data/<table>.json), so use lowercase letters, digits and hyphens, starting with a letter`,o.span,{description:`Rename the table to "${g}" (update DATATABLE/DATAFORM references too)`,edits:[{line:o.span.line,column:o.span.column+6,endLine:o.span.line,endColumn:o.span.column+6+o.name.length,newText:g}]})}if(a.has(o.name)?this.reportError("KL3031",`Duplicate DATA table "${o.name}": each table name may be declared once`,o.span):a.set(o.name,o),o.fields.length===0)if(o.records.length>0){let g=me("KL3080",`DATA "${o.name}" declares RECORD seeds but no FIELD schema: the records compile unchecked. Add FIELD declarations (e.g. FIELD "name" TEXT REQUIRED) to get compile-time type checking of every record.`,o.span);g.fix={description:'Add FIELD "name" TEXT to the table',edits:[{line:o.span.line+1,column:1,endLine:o.span.line+1,endColumn:1,newText:`        FIELD "name" TEXT
`}]},this.diagnostics.push(g)}else this.reportError("KL3031",`DATA "${o.name}" declares no FIELDs: a table needs at least one FIELD line`,o.span,{description:'Add FIELD "name" TEXT to the table',edits:[{line:o.span.line+1,column:1,endLine:o.span.line+1,endColumn:1,newText:`        FIELD "name" TEXT
`}]});let l=o.backend==="supabase",c=o.backend==="mysql"||o.backend==="postgres";l?this.checkSupabaseTable(o):c?this.checkSqlTable(o):o.repo===null?this.reportError("KL3032",`DATA "${o.name}" has no GitHub repository: write DATA "${o.name}" GITHUB "owner/repo" (create one with: kelik db create "${o.name}")`,o.span,{description:'Add GITHUB "owner/repo" to the DATA line',edits:[{line:o.span.line,column:o.span.column+6+o.name.length+1,endLine:o.span.line,endColumn:o.span.column+6+o.name.length+1,newText:' GITHUB "owner/repo"'}]}):/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(o.repo)||this.reportError("KL3032",`Invalid GitHub repository "${o.repo}" in DATA "${o.name}": expected "owner/repo"`,o.repoSpan??o.span,o.repoSpan===void 0?void 0:{description:'Change the repository to "owner/repo"',edits:[{line:o.repoSpan.line,column:o.repoSpan.column,endLine:o.repoSpan.endLine,endColumn:o.repoSpan.endColumn,newText:'"owner/repo"'}]}),this.checkUnknownProps(o.props,new Set(["GITHUB","REPO","SUBMIT","SEALKEY","SUPABASE","ANONKEY","PUBLIC","ROLES","PERMIT","MYSQL","POSTGRES"]),`DATA "${o.name}"`),this.checkDuplicateProps(o.props.filter(g=>g.name!=="PERMIT"),`DATA "${o.name}"`),this.checkSubmitProp(w(o.props,"SUBMIT"),`DATA "${o.name}"`);let d=w(o.props,"SEALKEY");if(d!==void 0){let g=typeof d.value=="string"?d.value.trim():"";/^[A-Za-z0-9+/]{43}=$/.test(g)||this.reportError("KL3056",`Invalid SEALKEY in DATA "${o.name}": expected the owner's seal public key as base64 encoding 32 bytes (kelik db sealkey prints it)`,d.span,{description:"Remove the SEALKEY pin (the runtime will trust schema.json instead)",edits:[{line:d.span.line,column:d.span.column,endLine:d.span.endLine,endColumn:d.span.endColumn,newText:""}]})}let p="private",u=w(o.props,"REPO");if(u!==void 0){let g=typeof u.value=="string"?u.value.trim().toLowerCase():"";if(On.includes(g))p=g;else{let T=ne(g,On);this.reportError("KL3032",`Invalid REPO "${String(u.value)}" in DATA "${o.name}": expected "private" or "public"`,u.span,T===null?void 0:{description:`Change REPO to "${T}"`,edits:[{line:u.span.line,column:u.span.column,endLine:u.span.endLine,endColumn:u.span.endColumn,newText:`REPO "${T}"`}]})}}let f=o.repo!==null?this.dataRepos?.[o.repo]:void 0,h=f??p,b=new Set;for(let g of o.fields){if(/^[a-z][a-z0-9_]*$/.test(g.name))(g.name==="id"||g.name==="created"||g.name==="updated"||g.name==="rev"||g.name==="deleted"||g.name==="__proto__"||g.name==="constructor"||g.name==="prototype"||(l||c)&&(g.name==="created_at"||g.name==="updated_at")||(l||c)&&g.name==="status"&&w(o.props,"SUBMIT")?.value?.trim().toLowerCase()==="queue")&&this.reportError("KL3037",`FIELD name "${g.name}" in DATA "${o.name}" is reserved: every record already carries id, created, updated, rev and deleted, and prototype keys are unsafe`,g.nameSpan??g.span,g.nameSpan===void 0?void 0:{description:`Rename the field to "${g.name}_value"`,edits:[{line:g.nameSpan.line,column:g.nameSpan.column,endLine:g.nameSpan.endLine,endColumn:g.nameSpan.endColumn,newText:`"${g.name}_value"`}]});else{let T=_r(g.name).replace(/-/g,"_")||"field";this.reportError("KL3037",`Invalid FIELD name "${g.name}" in DATA "${o.name}": field names become JSON keys, so use lowercase letters, digits and underscores, starting with a letter`,g.nameSpan??g.span,g.nameSpan===void 0?void 0:{description:`Rename the field to "${T}"`,edits:[{line:g.nameSpan.line,column:g.nameSpan.column,endLine:g.nameSpan.endLine,endColumn:g.nameSpan.endColumn,newText:`"${T}"`}]})}if(b.has(g.name)&&this.reportError("KL3031",`Duplicate FIELD "${g.name}" in DATA "${o.name}"`,g.span),b.add(g.name),!Nn.includes(g.type.toUpperCase())){let T=ne(g.type.toUpperCase(),Nn);this.reportError("KL3031",`Invalid FIELD type "${g.type}" for "${g.name}" in DATA "${o.name}": allowed types are ${Nn.join(", ")}`,g.span,T===null?void 0:{description:`Change the type of "${g.name}" to ${T}`,edits:[{line:g.span.line,column:g.span.column,endLine:g.span.endLine,endColumn:g.span.endColumn,newText:Ki({...g,type:T})}]})}if((g.type.toUpperCase()==="CHOICE"||g.type.toUpperCase()==="ENUM")&&(g.choices===void 0||g.choices.length===0)&&this.reportError("KL3031",`${g.type.toUpperCase()} field "${g.name}" in DATA "${o.name}" has no options: write FIELD "${g.name}" ${g.type.toUpperCase()} "Small,Medium,Large"`,g.span,{description:'Add options: CHOICE "Option 1,Option 2"',edits:[{line:g.span.line,column:g.span.column,endLine:g.span.endLine,endColumn:g.span.endColumn,newText:Ki({...g,choices:["Option 1","Option 2"]})}]}),g.encrypted&&!l&&!c&&this.reportWarning("KL3058",`ENCRYPTED on FIELD "${g.name}" in DATA "${o.name}" is redundant on the GitHub backend: PRIVATE fields are already AES-GCM-encrypted there. ENCRYPTED adds client-side encryption on the Supabase and MySQL/PostgreSQL backends.`,g.span),g.type.toUpperCase()==="RELATION"&&g.relation===void 0&&this.reportError("KL3063",`RELATION field "${g.name}" in DATA "${o.name}" names no target table: write FIELD "${g.name}" RELATION "customers" naming the DATA table it points to`,g.span),g.onDelete!==void 0&&g.type.toUpperCase()!=="RELATION"&&this.reportError("KL3063",`ONDELETE on FIELD "${g.name}" in DATA "${o.name}" only applies to RELATION fields: make it FIELD "${g.name}" RELATION "<table>" ONDELETE ${g.onDelete}, or remove ONDELETE`,g.span),g.onDelete!==void 0&&!["RESTRICT","CASCADE","SETNULL"].includes(g.onDelete.toUpperCase())){let T=ne(g.onDelete.toUpperCase(),["RESTRICT","CASCADE","SETNULL"]);this.reportError("KL3063",`ONDELETE "${g.onDelete}" on FIELD "${g.name}" in DATA "${o.name}" is not a delete behaviour: use RESTRICT (default \u2014 refuse to delete referenced rows), CASCADE (delete referencing rows too) or SETNULL (clear the link)${T?` \u2014 did you mean ${T}?`:""}`,g.span,T?{description:`Change ONDELETE to ${T}`,edits:[{line:g.span.line,column:g.span.column,endLine:g.span.endLine,endColumn:g.span.endColumn,newText:Ki({...g,onDelete:T})}]}:void 0)}g.onDelete==="SETNULL"&&g.required&&this.reportError("KL3063",`RELATION field "${g.name}" in DATA "${o.name}" is REQUIRED but ONDELETE SETNULL would null it when the target row is deleted: drop REQUIRED or use ONDELETE RESTRICT`,g.span),g.owner&&(!l&&!c&&this.reportError("KL3064",`OWNER field "${g.name}" in DATA "${o.name}" needs the Supabase or MySQL/PostgreSQL backend: per-user ownership is enforced server-side (Postgres row-level security, or the generated API's owner checks). The GitHub backend has one shared sign-in, so it cannot isolate rows per user. Switch DATA "${o.name}" to SUPABASE, MYSQL or POSTGRES, or drop OWNER.`,g.span),(g.private||g.encrypted)&&this.reportError("KL3064",`OWNER field "${g.name}" in DATA "${o.name}" cannot be PRIVATE/ENCRYPTED: row-level security must read the owner id to enforce ownership. Remove PRIVATE/ENCRYPTED from "${g.name}".`,g.span)),g.perUser&&(g.encrypted||this.reportError("KL3064",`PERUSER on FIELD "${g.name}" in DATA "${o.name}" needs ENCRYPTED: per-user keys only apply to client-side encrypted fields. Write FIELD "${g.name}" ${g.type} PRIVATE ENCRYPTED PERUSER, or remove PERUSER.`,g.span),!l&&!c&&this.reportError("KL3064",`PERUSER on FIELD "${g.name}" in DATA "${o.name}" needs the Supabase or MySQL/PostgreSQL backend: per-user keys derive from the signed-in user id. The GitHub backend uses one shared password key.`,g.span))}let m=o.fields.filter(g=>g.owner);m.length>1&&this.reportError("KL3064",`DATA "${o.name}" declares ${m.length} OWNER fields (${m.map(g=>`"${g.name}"`).join(", ")}): a row has one owner. Keep one OWNER field.`,m[1]?.span??o.span),o.fields.some(g=>g.perUser)&&m.length===0&&this.reportError("KL3064",`DATA "${o.name}" has PERUSER fields but no OWNER field: per-user encryption keys belong to the row's owner, so add FIELD "owner_id" OWNER \u2014 otherwise values encrypted by one user could never be opened by anyone else.`,o.span);let y=typeof w(o.props,"SUBMIT")?.value=="string"?(w(o.props,"SUBMIT")?.value).trim().toLowerCase():"";m.some(g=>g.required)&&y==="queue"&&this.reportError("KL3064",`DATA "${o.name}" takes anonymous queue submissions but its OWNER field is REQUIRED: anonymous submitters have no user id, so their rows could not be stored. Drop REQUIRED from the OWNER field (guest rows get no owner and stay staff-only), or use SUBMIT "direct" with ACCOUNT sign-in.`,m[0]?.span??o.span),o.fields.some(g=>g.perUser)&&y==="queue"&&this.reportError("KL3064",`DATA "${o.name}" has PERUSER fields but takes anonymous queue submissions: anonymous submitters have no personal key, so their PERUSER values could never be encrypted. Use ENCRYPTED with SEALKEY for queue tables, or drop the queue so signed-in users write their own rows.`,o.span),this.checkRecords(o),this.checkPermits(o,l||c);let x=o.fields.filter(g=>g.private);if(!l&&!c&&h==="public"&&x.length>0){let g=f!==void 0;this.reportError("KL3033",`DATA "${o.name}" declares PRIVATE field(s) ${x.map(T=>`"${T.name}"`).join(", ")} but its repository ${o.repo??""} is public${g?" (recorded in kelik.json)":""}. PRIVATE values are encrypted before storage, but a public repository exposes record counts, timestamps and every non-private field to the world \u2014 Kelik refuses to build this. Make the repository private${g?" on GitHub, then run kelik db status to refresh kelik.json":""}, or remove PRIVATE.`,u?.span??o.span,!g&&u!==void 0?{description:'Change REPO to "private" (and make the GitHub repository private)',edits:[{line:u.span.line,column:u.span.column,endLine:u.span.endLine,endColumn:u.span.endColumn,newText:'REPO "private"'}]}:void 0)}}for(let o of n)for(let l of o.fields){if(l.relation===void 0)continue;let c=a.get(l.relation);if(c===void 0){let d=ne(l.relation,[...a.keys()]);this.reportError("KL3063",`RELATION field "${l.name}" in DATA "${o.name}" points to "${l.relation}", which is not a DATA table on this page${d?`: did you mean "${d}"?`:`: declare DATA "${l.relation}" first`}`,l.span,d===null?void 0:{description:`Point the relation at DATA "${d}"`,edits:[{line:l.span.line,column:l.span.column,endLine:l.span.endLine,endColumn:l.span.endColumn,newText:`FIELD "${l.name}" RELATION "${d}"${l.required?" REQUIRED":""}`}]});continue}c.backend!==o.backend?this.reportError("KL3063",`RELATION field "${l.name}" in DATA "${o.name}" points to DATA "${c.name}" on the ${c.backend} backend: relations cannot span backends. Move both tables to the same backend.`,l.span):o.backend==="supabase"&&(o.supabaseUrl??"").replace(/\/+$/,"")!==(c.supabaseUrl??"").replace(/\/+$/,"")&&this.reportError("KL3063",`RELATION field "${l.name}" in DATA "${o.name}" points to DATA "${c.name}" in a different Supabase project: a foreign key cannot span projects. Use one project URL for both tables.`,l.span),l.relation===o.name&&this.reportWarning("KL3063",`RELATION field "${l.name}" in DATA "${o.name}" points at its own table: self-relations work (e.g. category trees) but picker labels may repeat \u2014 check the target's display field`,l.span)}let s=new Set;for(let o of r){let l=o.kind==="DataTable"?"DATATABLE":o.kind==="DataStats"?"DATASTATS":"DATAFORM";if(this.checkUnknownProps(o.props,o.kind==="DataTable"?new Set(["TITLE","EDITABLE","LIVE","ROWCALL","ROWCALLLABEL","FILTER","JOIN","PAGE","SEARCH","SORT"]):o.kind==="DataStats"?new Set(["TITLE","SUM","COUNT","RECENT"]):new Set(["TITLE","SUBMIT","BUTTON"]),l),this.checkDuplicateProps(o.props,l),o.kind==="DataForm"&&this.checkSubmitProp(w(o.props,"SUBMIT"),"DATAFORM"),o.kind==="DataTable"){let m=w(o.props,"EDITABLE");m!==void 0&&m.value!==!0&&m.value!==!1&&!(typeof m.value=="string"&&["TRUE","FALSE"].includes(m.value.trim().toUpperCase()))&&this.reportError("KL3031",`Invalid EDITABLE "${String(m.value)}" in DATATABLE "${o.table}": expected TRUE or FALSE`,m.span,{description:"Change EDITABLE to TRUE",edits:[{line:m.span.line,column:m.span.column,endLine:m.span.endLine,endColumn:m.span.endColumn,newText:"EDITABLE TRUE"}]})}let c=a.get(o.table);if(c===void 0){let m=ne(o.table,[...a.keys()]);this.reportError("KL3034",`${l} "${o.table}" names a table with no DATA block: declare DATA "${o.table}" GITHUB "owner/repo" first`,o.span,m===null?void 0:{description:`Bind the view to DATA "${m}"`,edits:[{line:o.span.line,column:o.span.column+l.length+2,endLine:o.span.line,endColumn:o.span.column+l.length+2+o.table.length,newText:m}]});continue}s.add(o.table);let d=c.backend==="supabase",p=c.backend==="mysql"||c.backend==="postgres";if(o.kind==="DataStats"&&this.checkDataStats(o,c),o.kind==="DataTable"){let m=w(o.props,"LIVE");m!==void 0&&(m.value===!0||typeof m.value=="string"&&m.value.trim().toUpperCase()==="TRUE")&&!d&&this.reportError("KL3060",`DATATABLE "${o.table}" sets LIVE TRUE but DATA "${o.table}" uses the ${c.backend} backend, which has no realtime channel. Switch the table to SUPABASE for live updates, or remove LIVE (the table refreshes on load).`,m.span,{description:"Remove LIVE (this backend refreshes on load)",edits:[{line:m.span.line,column:1,endLine:m.span.line+1,endColumn:1,newText:""}]});let x=w(o.props,"ROWCALL");if(x!==void 0){if(!d)this.reportError("KL3060",`DATATABLE "${o.table}" uses ROWCALL but DATA "${o.table}" uses the ${c.backend} backend: ACTION RPCs are a Supabase (Postgres) feature. Switch the table to SUPABASE or remove ROWCALL.`,x.span);else if(typeof x.value!="string"||!e.actions.some(T=>T.name===x.value)){let T=typeof x.value=="string"?ne(x.value,e.actions.map(L=>L.name)):null;this.reportError("KL3059",`ROWCALL "${String(x.value)}" in DATATABLE "${o.table}" names no ACTION block${T?`: did you mean "${T}"?`:`: declare ACTION "${String(x.value)}" with TABLE/DECREMENT props first`}`,x.span,T===null?void 0:{description:`Call ACTION "${T}" instead`,edits:[{line:x.span.line,column:x.span.column,endLine:x.span.endLine,endColumn:x.span.endColumn,newText:`ROWCALL "${T}"`}]})}}let g=w(o.props,"FILTER");if(g!==void 0){let T=typeof g.value=="string"?g.value:"",L=T.indexOf("="),C=L>0?T.slice(0,L).trim():"",O=L>0?T.slice(L+1):"",$=c.fields.find(R=>R.name===C);if(C==="status"||$!==void 0){if(C==="status"){let R=["pending","approved","rejected","paid"];if(!R.includes(O.trim().toLowerCase())){let G=ne(O.trim().toLowerCase(),R)??"pending";this.reportError("KL3083",`FILTER "${T}" in DATATABLE "${o.table}" filters on status "${O}", which is not a record status (${R.join(", ")})`,g.span,this.replacePropFix(g,`status=${G}`,`Filter on status "${G}"`))}}else if($!==void 0){let R=this.fieldValueProblem($,O);R!==null&&this.reportError("KL3083",`FILTER "${T}" in DATATABLE "${o.table}" compares ${$.type.toUpperCase()} field "${C}" with "${O}", which ${R.problem}`,g.span,R.fixed===void 0?void 0:this.replacePropFix(g,`${C}=${R.fixed}`,`Filter on "${C}=${R.fixed}"`))}}else{let R=ne(C,[...c.fields.map(G=>G.name),"status"]);this.reportError("KL3034",`FILTER "${T}" in DATATABLE "${o.table}" is not field=value on a declared field (or status): use e.g. FILTER "status=pending"${R?`. Did you mean "${R}"?`:""}`,g.span,R===null?void 0:this.replacePropFix(g,`${R}=${O===""?"pending":O}`,`Filter on "${R}" instead`))}}this.checkViewQuery(o,c,a)}let u=w(o.props,"EDITABLE"),f=o.kind==="DataTable"&&(u?.value===!0||typeof u?.value=="string"&&u.value.trim().toUpperCase()==="TRUE");if(o.kind==="DataForm"){let m=this.effectiveSubmit(o,c);m==="pr"&&(d||p)&&this.reportError("KL3036",`DATAFORM "${o.table}" uses SUBMIT "pr" but DATA "${o.table}" is on the ${c.backend} backend: use SUBMIT "queue" (records arrive as pending for the owner to approve)`,w(o.props,"SUBMIT")?.span??o.span),m==="queue"&&!d&&!p&&this.reportError("KL3036",`DATAFORM "${o.table}" uses SUBMIT "queue" but DATA "${o.table}" is on the GitHub backend: use SUBMIT "pr" (submissions open a Pull Request for the owner to merge)`,w(o.props,"SUBMIT")?.span??o.span)}let h=o.kind==="DataTable"?f:o.kind==="DataForm"?this.effectiveSubmit(o,c)==="direct":!1,b=d?"supabase":p?"api":"github";h&&i!==b&&this.reportError("KL3034",`${l} "${o.table}" writes records (${o.kind==="DataTable"?"EDITABLE TRUE":'SUBMIT "direct"'}) but the page has no ACCOUNT with LOGIN "${b}": ${d?"Supabase writes need a signed-in user (row-level security decides who may write)":p?"the generated API only accepts writes from signed-in users":"writes need GitHub sign-in"}. Add ACCOUNT with LOGIN "${b}"${d||p?', or use SUBMIT "queue" for public submissions':', or use SUBMIT "pr" for public submissions'}.`,o.span,e.body===null?void 0:{description:`Add an ACCOUNT block with LOGIN "${b}"`,edits:[{line:e.body.span.line,column:1,endLine:e.body.span.line,endColumn:1,newText:`    ACCOUNT
        LOGIN "${b}"
    END ACCOUNT
`}]})}for(let o of n)s.has(o.name)||this.reportWarning("KL3034",`DATA "${o.name}" is never displayed: add DATATABLE "${o.name}" or DATAFORM "${o.name}" to the BODY`,o.span);if(i!==null&&n.length>0){let o=new Set(n.map(c=>c.backend));if(!(i==="api"?o.has("mysql")||o.has("postgres"):o.has(i))){let c=o.has("mysql")||o.has("postgres")?"api":[...o][0];this.reportError("KL3057",`ACCOUNT LOGIN "${i}" does not match any DATA backend on this page (${[...o].join(", ")}): sign-in would never unlock these tables. Change LOGIN to "${c}".`,e.account?.span??e.span)}}this.checkActionsAndPayments(e,a),this.checkFunctionsAndApis(e,a)}recordPlaceholder(e){switch(e.type.toUpperCase()){case"BOOL":return"TRUE";case"NUMBER":return'"0"';case"MONEY":return'"0.00"';case"DATE":return'"2026-01-01"';case"EMAIL":return'"name@example.com"';case"TEL":return'"+440000000000"';case"URL":return'"https://example.com"';case"IMAGE":return'"image.jpg"';case"CHOICE":case"ENUM":return`"${e.choices?.[0]??"Option"}"`;case"RELATION":return'"record-id"';default:return'"value"'}}isRealDate(e){let n=/^(\d{4})-(\d{2})-(\d{2})$/.exec(e.trim());if(n===null)return!1;let r=Number(n[1]),i=Number(n[2]),a=Number(n[3]),s=new Date(Date.UTC(r,i-1,a));return s.getUTCFullYear()===r&&s.getUTCMonth()===i-1&&s.getUTCDate()===a}isRecordUrl(e){let n=e.trim();if(n===""||/[\s\u0000-\u0020\u007f]/.test(n)||!fn(n))return!1;if(/^https?:\/\//i.test(n))try{return new URL(n).hostname!==""}catch{return!1}return!0}isRecordImage(e){if(!this.isRecordUrl(e))return!1;let n=e.trim().split(/[?#]/)[0];return/\.(png|jpe?g|gif|webp|svg|avif)$/i.test(n)}fieldValueProblem(e,n){let r=e.type.toUpperCase(),i=n.trim();switch(r){case"TEXT":case"PASSWORD":return null;case"NUMBER":return/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(i)?null:{problem:"is not a number",fixed:"0"};case"MONEY":{if(/^[£$€]?\s?\d+(?:\.\d{1,2})?$/.test(i))return null;let a=/(\d+(?:\.\d+)?)/.exec(i.replace(/,/g,"")),s=a!==null?Number(a[1]):Number.NaN;return{problem:'is not a money amount (expected e.g. "4.50" or "\xA34.50")',...Number.isFinite(s)&&s>=0?{fixed:s.toFixed(2)}:{fixed:"0.00"}}}case"BOOL":return/^(true|false)$/i.test(i)?null:{problem:"is not a boolean (expected TRUE or FALSE)",fixed:/^(yes|y|1)$/i.test(i)?"true":/^(no|n|0)$/i.test(i)?"false":"true"};case"DATE":{if(this.isRealDate(i))return null;let a=/^(\d{4})[/.](\d{1,2})[/.](\d{1,2})$/.exec(i);return{problem:"is not a real date in YYYY-MM-DD form",fixed:a!==null?`${a[1]}-${a[2].padStart(2,"0")}-${a[3].padStart(2,"0")}`:"2026-01-01"}}case"EMAIL":return/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(i)?null:{problem:"is not an email address",fixed:"name@example.com"};case"TEL":return/^\+?[0-9][0-9 ()-]{5,}$/.test(i)?null:{problem:"is not a phone number",fixed:"+440000000000"};case"URL":return this.isRecordUrl(i)?null:{problem:"is not a valid URL (http:, https:, mailto:, tel: or a relative path)",fixed:"https://example.com"};case"IMAGE":return this.isRecordImage(i)?null:{problem:'is not an image URL/path (expected e.g. "photos/soup.jpg" or an https image URL)',fixed:"image.jpg"};case"CHOICE":case"ENUM":{let a=e.choices??[];if(a.includes(i))return null;let s=ne(i,a)??a[0];return{problem:`is not one of the declared ${r} options (${a.join(", ")})`,...s!==void 0?{fixed:s}:{}}}case"RELATION":return i!==""?null:{problem:"is empty (a RELATION value is the target record's id)",fixed:"record-id"};default:return null}}checkRecords(e){if(e.records.length===0||e.fields.length===0)return;let n=new Map;for(let i of e.fields)n.has(i.name)||n.set(i.name,i);let r=(i,a)=>({description:a,edits:[{line:i.line,column:1,endLine:i.line+1,endColumn:1,newText:""}]});for(let i of e.records){let a=new Set;for(let s of i.values){if(a.has(s.name)){this.reportError("KL3082",`RECORD in DATA "${e.name}" sets field "${s.name}" twice: each field may appear once per RECORD`,s.span,r(s.span,`Remove the duplicate "${s.name}" line`));continue}a.add(s.name);let o=n.get(s.name);if(o===void 0){let d=ne(s.name,[...n.keys()]);this.reportError("KL3079",`RECORD in DATA "${e.name}" sets unknown field "${s.name}": the table declares ${[...n.keys()].map(p=>`"${p}"`).join(", ")}${d?`. Did you mean "${d}"?`:""}`,s.nameSpan,d===null?r(s.span,`Remove the unknown "${s.name}" line`):{description:`Rename "${s.name}" to "${d}"`,edits:[{line:s.nameSpan.line,column:s.nameSpan.column,endLine:s.nameSpan.endLine,endColumn:s.nameSpan.endColumn,newText:`"${d}"`}]});continue}if(o.owner){this.reportError("KL3077",`RECORD in DATA "${e.name}" sets OWNER field "${s.name}": owner ids come from the signed-in user at runtime and cannot be seeded from source`,s.span,r(s.span,`Remove the "${s.name}" line (owners are set at runtime)`));continue}if(o.private||o.encrypted){this.reportError("KL3077",`RECORD in DATA "${e.name}" sets ${o.encrypted?"ENCRYPTED":"PRIVATE"} field "${s.name}": private values must never be seeded from source (they would sit in plaintext in the repository). Seed records carry public fields only; private fields are filled by submissions.`,s.span,r(s.span,`Remove the "${s.name}" line (private fields cannot be seeded)`));continue}let l=o.type.toUpperCase();if(l==="CHOICE"||l==="ENUM"){if(typeof s.value!="string"){let d=o.choices?.[0]??"Option";this.reportError("KL3077",`RECORD value for ${l} field "${s.name}" in DATA "${e.name}" is a boolean: ${l} values are quoted strings, one of ${(o.choices??[]).join(", ")}`,s.valueSpan,{description:`Change "${s.name}" to "${d}"`,edits:[{line:s.valueSpan.line,column:s.valueSpan.column,endLine:s.valueSpan.endLine,endColumn:s.valueSpan.endColumn,newText:`"${d}"`}]})}else{let d=this.fieldValueProblem(o,s.value);d!==null&&this.reportError("KL3081",`RECORD value "${s.value}" for ${l} field "${s.name}" in DATA "${e.name}" ${d.problem}`,s.valueSpan,d.fixed===void 0?void 0:{description:`Change "${s.name}" to "${d.fixed}"`,edits:[{line:s.valueSpan.line,column:s.valueSpan.column,endLine:s.valueSpan.endLine,endColumn:s.valueSpan.endColumn,newText:`"${d.fixed}"`}]})}continue}if(l==="BOOL"){if(typeof s.value=="boolean")continue;let d=this.fieldValueProblem(o,s.value);d!==null&&this.reportError("KL3077",`RECORD value "${s.value}" for BOOL field "${s.name}" in DATA "${e.name}" ${d.problem}: write TRUE or FALSE`,s.valueSpan,{description:`Change "${s.name}" to ${(d.fixed??"true").toUpperCase()}`,edits:[{line:s.valueSpan.line,column:s.valueSpan.column,endLine:s.valueSpan.endLine,endColumn:s.valueSpan.endColumn,newText:(d.fixed??"true").toUpperCase()}]});continue}if(typeof s.value!="string"){let d=this.recordPlaceholder(o);this.reportError("KL3077",`RECORD value for ${l} field "${s.name}" in DATA "${e.name}" is a boolean: ${l} values are quoted strings, e.g. "${s.name}" ${d}`,s.valueSpan,{description:`Change "${s.name}" to ${d}`,edits:[{line:s.valueSpan.line,column:s.valueSpan.column,endLine:s.valueSpan.endLine,endColumn:s.valueSpan.endColumn,newText:d}]});continue}if(o.required&&s.value.trim()===""){let d=this.recordPlaceholder(o);this.reportError("KL3078",`RECORD in DATA "${e.name}" leaves REQUIRED field "${s.name}" empty: give it a value, e.g. "${s.name}" ${d}`,s.valueSpan,{description:`Set "${s.name}" to ${d}`,edits:[{line:s.valueSpan.line,column:s.valueSpan.column,endLine:s.valueSpan.endLine,endColumn:s.valueSpan.endColumn,newText:d}]});continue}let c=this.fieldValueProblem(o,s.value);c!==null&&this.reportError("KL3077",`RECORD value "${s.value}" for ${l} field "${s.name}" in DATA "${e.name}" ${c.problem}`,s.valueSpan,c.fixed===void 0?void 0:{description:`Change "${s.name}" to "${c.fixed}"`,edits:[{line:s.valueSpan.line,column:s.valueSpan.column,endLine:s.valueSpan.endLine,endColumn:s.valueSpan.endColumn,newText:`"${c.fixed}"`}]})}for(let s of e.fields){if(!s.required||s.owner||s.private||s.encrypted||a.has(s.name))continue;let o=this.recordPlaceholder(s);this.reportError("KL3078",`RECORD in DATA "${e.name}" is missing REQUIRED field "${s.name}" (${s.type.toUpperCase()}): add "${s.name}" ${o} to the RECORD`,i.span,{description:`Add "${s.name}" ${o} to the RECORD`,edits:[{line:i.span.line+1,column:1,endLine:i.span.line+1,endColumn:1,newText:`        "${s.name}" ${o}
`}]})}}}checkPermits(e,n){let r=w(e.props,"ROLES"),i=e.props.filter(c=>c.name==="PERMIT");if(!n){(r!==void 0||i.length>0)&&this.reportError("KL3064",`DATA "${e.name}" declares ROLES/PERMIT on the GitHub backend: per-user permissions are enforced server-side (Postgres row-level security, or the generated MySQL/PostgreSQL API's role checks). The GitHub backend has one shared sign-in (repository access decides). Switch DATA "${e.name}" to SUPABASE, MYSQL or POSTGRES, or remove ROLES/PERMIT.`,r?.span??i[0]?.span??e.span);return}let a=["owner","staff","kitchen"];if(r!==void 0){a=(typeof r.value=="string"?r.value:"").split(",").map(d=>d.trim().toLowerCase()).filter(d=>d!==""),a.length===0&&this.reportError("KL3064",`ROLES in DATA "${e.name}" is empty: write ROLES "owner,staff,kitchen" (comma-separated role names)`,r.span);for(let d of a)/^[a-z][a-z0-9-]*$/.test(d)||this.reportError("KL3064",`Invalid role "${d}" in ROLES of DATA "${e.name}": role names are lowercase slugs (they become profiles.role values)`,r.span),(d==="public"||d==="authenticated"||d==="owner-row")&&this.reportError("KL3064",`Role name "${d}" in DATA "${e.name}" is reserved: public, authenticated and owner-row are built-in PERMIT actors, not roles`,r.span);new Set(a).size!==a.length&&this.reportError("KL3064",`ROLES in DATA "${e.name}" repeats a role name`,r.span)}let s=e.fields.some(c=>c.owner),o=e.fields.filter(c=>c.private),l=new Set;for(let c of i){let d=typeof c.value=="string"?c.value:"",p=d.trim().split(/\s+/),u=(p[0]??"").toUpperCase();if(u!=="READ"&&u!=="WRITE"&&u!=="DELETE"){this.reportError("KL3064",`PERMIT "${d}" in DATA "${e.name}" does not start with READ, WRITE or DELETE: write e.g. PERMIT "READ staff,owner"`,c.span);continue}l.has(u)&&this.reportError("KL3064",`Duplicate PERMIT ${u} in DATA "${e.name}": declare each operation once, listing every actor`,c.span),l.add(u);let f=p.slice(1).join(" ").split(",").map(h=>h.trim().toLowerCase()).filter(h=>h!=="");f.length===0&&this.reportError("KL3064",`PERMIT ${u} in DATA "${e.name}" names no actors: write e.g. PERMIT "${u} staff,owner" (public, authenticated, owner-row, or a role from ROLES)`,c.span);for(let h of f)if(!(h==="public"||h==="authenticated")){if(h==="owner-row"){s||this.reportError("KL3064",`PERMIT ${u} in DATA "${e.name}" uses owner-row but the table has no OWNER field: add FIELD "owner_id" OWNER so rows carry their owner`,c.span);continue}if(!a.includes(h)){let b=ne(h,[...a,"public","authenticated","owner-row"]);this.reportError("KL3064",`PERMIT ${u} in DATA "${e.name}" names unknown actor "${h}": actors are public, authenticated, owner-row, or a role from ROLES (${a.join(", ")})${b?` \u2014 did you mean "${b}"?`:""}`,c.span)}}u==="READ"&&f.includes("public")&&o.length>0&&this.reportError("KL3058",`PERMIT READ public in DATA "${e.name}" would expose PRIVATE field(s) ${o.map(h=>`"${h.name}"`).join(", ")} to anonymous readers: row-level security is row-level, not column-level, so public reads return every column. Restrict READ to signed-in actors, or publish a column-filtered view with API "${e.name}" PUBLIC instead.`,c.span),u==="WRITE"&&f.includes("public")&&this.reportWarning("KL3064",`PERMIT WRITE public in DATA "${e.name}" lets anyone insert and update rows without signing in. For moderated public submissions use SUBMIT "queue" instead (rows arrive as pending).`,c.span)}}checkViewQuery(e,n,r){let i=w(e.props,"JOIN");if(i!==void 0){let c=typeof i.value=="string"?i.value:"",d=new Map(n.fields.filter(p=>p.relation!==void 0).map(p=>[p.relation,p]));for(let p of c.split(",")){let u=p.trim(),f=u.indexOf(".");if(f<=0){let y=[...d.keys()],x=d.has(u)?u:ne(u,y);this.reportError("KL3063",`JOIN "${u}" in DATATABLE "${e.table}" is not table.field: write e.g. JOIN "customers.name"`,i.span,x===null?void 0:this.replacePropFix(i,c.replace(u,`${x}.id`),`Join "${x}.id" instead`));continue}let h=u.slice(0,f),b=u.slice(f+1);if(!d.has(h)){let y=`${h.replace(/-/g,"_")}_id`;this.reportError("KL3063",`JOIN "${u}" in DATATABLE "${e.table}" has no relation to follow: DATA "${e.table}" declares no RELATION field to "${h}". Add FIELD "${y}" RELATION "${h}" to DATA "${e.table}" first.`,i.span,{description:`Add FIELD "${y}" RELATION "${h}" to DATA "${e.table}"`,edits:[{line:n.span.line+1,column:1,endLine:n.span.line+1,endColumn:1,newText:`        FIELD "${y}" RELATION "${h}"
`}]});continue}let m=r.get(h);if(m!==void 0&&b!=="id"&&!m.fields.some(y=>y.name===b)){let y=ne(b,m.fields.map(x=>x.name));this.reportError("KL3063",`JOIN "${u}" in DATATABLE "${e.table}" names field "${b}", which DATA "${h}" does not declare${y?`: did you mean "${h}.${y}"?`:""}`,i.span,y===null?void 0:this.replacePropFix(i,c.replace(u,`${h}.${y}`),`Join "${h}.${y}" instead`))}}}let a=w(e.props,"PAGE");if(a!==void 0){let c=typeof a.value=="number"?a.value:Number(String(a.value).trim());(!Number.isInteger(c)||c<1||c>500)&&this.reportError("KL3066",`Invalid PAGE "${String(a.value)}" in DATATABLE "${e.table}": PAGE is a page size between 1 and 500, e.g. PAGE "50"`,a.span)}let s=c=>c==="created"||c==="status"||n.fields.some(d=>d.name===c),o=w(e.props,"SEARCH");if(o!==void 0){let d=(typeof o.value=="string"?o.value:"").split(",").map(p=>p.trim()).filter(p=>p!=="");d.length===0&&this.reportError("KL3066",`SEARCH in DATATABLE "${e.table}" names no fields: write e.g. SEARCH "name,item"`,o.span);for(let p of d)if(!s(p)||p==="created"||p==="status"){let u=n.fields.filter(h=>["TEXT","EMAIL","TEL","URL","CHOICE","ENUM","IMAGE"].includes(h.type.toUpperCase())).map(h=>h.name),f=ne(p,u)??u[0]??null;this.reportError("KL3066",`SEARCH field "${p}" in DATATABLE "${e.table}" is not a declared text field of DATA "${e.table}": SEARCH matches text columns, e.g. SEARCH "name,item"${f?`. Did you mean "${f}"?`:""}`,o.span,f===null?void 0:this.replacePropFix(o,d.map(h=>h===p?f:h).join(","),`Search "${f}" instead`))}}let l=w(e.props,"SORT");if(l!==void 0){let c=typeof l.value=="string"?l.value.trim():"",d=c.split(/\s+/),p=d[0]??"",u=(d[1]??"asc").toLowerCase();if(s(p)){if(u!=="asc"&&u!=="desc"){let f=ne(u,["asc","desc"])??"asc";this.reportError("KL3066",`SORT "${c}" in DATATABLE "${e.table}" has direction "${d[1]}": expected "asc" or "desc", e.g. SORT "created desc"`,l.span,this.replacePropFix(l,`${p} ${f}`,`Sort "${f}" instead`))}}else{let f=ne(p,[...n.fields.map(h=>h.name),"created","status"]);this.reportError("KL3066",`SORT "${c}" in DATATABLE "${e.table}" names unknown field "${p}": sort by a declared field or "created", e.g. SORT "created desc"${f?`. Did you mean "${f}"?`:""}`,l.span,f===null?void 0:this.replacePropFix(l,`${f} ${u==="desc"?"desc":"asc"}`,`Sort by "${f}" instead`))}}}checkFunctionsAndApis(e,n){let r=new Set;for(let s of e.functions){/^[a-z][a-z0-9-]*$/.test(s.name)||this.reportError("KL3065",`Invalid FUNCTION name "${s.name}": function names become Edge Function names (kelik-<name>), so use lowercase letters, digits and hyphens, starting with a letter`,s.span),r.has(s.name)&&this.reportError("KL3065",`Duplicate FUNCTION "${s.name}": each function name may be declared once`,s.span),r.add(s.name),this.checkUnknownProps(s.props,new Set(["TABLE","AUTH"]),`FUNCTION "${s.name}"`),this.checkDuplicateProps(s.props,`FUNCTION "${s.name}"`);let o=w(s.props,"TABLE"),l=typeof o?.value=="string"?o.value:"",c=n.get(l);c===void 0?this.reportError("KL3065",`FUNCTION "${s.name}" has no valid TABLE: add TABLE "orders" naming the Supabase DATA table it works with (the scaffold's typed row and validation come from its FIELDs)`,o?.span??s.span):c.backend!=="supabase"&&this.reportError("KL3065",`FUNCTION "${s.name}" targets DATA "${l}" on the GitHub backend: Edge Functions run on Supabase. Switch DATA "${l}" to SUPABASE.`,o?.span??s.span);let d=w(s.props,"AUTH");d!==void 0&&!(typeof d.value=="string"&&["required","none"].includes(d.value.trim().toLowerCase()))&&this.reportError("KL3065",`Invalid AUTH "${String(d.value)}" in FUNCTION "${s.name}": expected "required" (reject callers without a user token) or "none" (public endpoint)`,d.span)}for(let s of e.triggers){let o=n.get(s.table);if(o===void 0?this.reportError("KL3065",`ON ${s.event} "${s.table}" names a table with no DATA block: declare DATA "${s.table}" first`,s.span):o.backend!=="supabase"&&this.reportError("KL3065",`ON ${s.event} "${s.table}" needs the Supabase backend: triggers are Postgres triggers. Switch DATA "${s.table}" to SUPABASE.`,s.span),!r.has(s.call)){let l=ne(s.call,[...r]);this.reportError("KL3065",`ON ${s.event} "${s.table}" calls "${s.call}", which is not a declared FUNCTION${l?`: did you mean "${l}"?`:`: declare FUNCTION "${s.call}" first`}`,s.span)}}let i=new Set;for(let s of e.schedules){/^[a-z][a-z0-9-]*$/.test(s.name)||this.reportError("KL3065",`Invalid SCHEDULE name "${s.name}": schedule names become pg_cron job names, so use lowercase letters, digits and hyphens, starting with a letter`,s.span),i.has(s.name)&&this.reportError("KL3065",`Duplicate SCHEDULE "${s.name}": each schedule name may be declared once`,s.span),i.add(s.name),this.checkUnknownProps(s.props,new Set(["CRON","CALL"]),`SCHEDULE "${s.name}"`),this.checkDuplicateProps(s.props,`SCHEDULE "${s.name}"`);let o=w(s.props,"CRON"),l=typeof o?.value=="string"?o.value.trim():"";Xl(l)||this.reportError("KL3065",`SCHEDULE "${s.name}" has invalid CRON "${l}": expected a five-field cron expression like "0 8 * * *" (minute hour day month weekday)`,o?.span??s.span);let c=w(s.props,"CALL"),d=typeof c?.value=="string"&&c.value!==""?c.value:s.name;r.has(d)||this.reportError("KL3065",`SCHEDULE "${s.name}" calls "${d}", which is not a declared FUNCTION: declare FUNCTION "${d}" (the job invokes it on the cron schedule)`,c?.span??s.span)}let a=new Set;for(let s of e.apis){let o=n.get(s.table);if(o===void 0){this.reportError("KL3066",`API "${s.table}" names a table with no DATA block: declare DATA "${s.table}" first`,s.span);continue}o.backend!=="supabase"&&this.reportError("KL3066",`API "${s.table}" needs the Supabase backend: the documented REST surface is PostgREST. The GitHub backend has no query API \u2014 switch DATA "${s.table}" to SUPABASE.`,s.span),a.has(s.table)&&this.reportError("KL3066",`Duplicate API "${s.table}": declare each table's API once`,s.span),a.add(s.table)}}checkSupabaseTable(e){let n=(e.supabaseUrl??"").trim();if(n==="")this.reportError("KL3057",`DATA "${e.name}" uses the Supabase backend but names no project: write DATA "${e.name}" SUPABASE "https://your-ref.supabase.co" (or add a "supabase" entry to kelik.json). Create the project free at supabase.com, then run: kelik db create --backend supabase`,e.span,{description:"Add the Supabase project URL to the DATA line",edits:[{line:e.span.line,column:e.span.column+6+e.name.length+1,endLine:e.span.line,endColumn:e.span.column+6+e.name.length+1,newText:' SUPABASE "https://your-ref.supabase.co"'}]});else{let f=!1;try{let h=new URL(n),b=["localhost","127.0.0.1","::1"].includes(h.hostname);f=h.protocol==="https:"||h.protocol==="http:"&&b}catch{f=!1}f||this.reportError("KL3057",`Invalid Supabase project URL "${n}" in DATA "${e.name}": expected an https URL like "https://your-ref.supabase.co"`,e.supabaseSpan??e.span)}let r=w(e.props,"ANONKEY"),i=typeof r?.value=="string"?r.value.trim():"";i===""?this.reportError("KL3057",`DATA "${e.name}" has no ANONKEY: add ANONKEY "eyJ..." with the project's anon (public) key from Supabase \u2192 Settings \u2192 API. The anon key is safe to publish \u2014 row-level security decides what it may do. Never use the service_role secret key (KL3030).`,e.span,{description:"Add an ANONKEY placeholder (replace with the project's anon key)",edits:[{line:e.span.line+1,column:1,endLine:e.span.line+1,endColumn:1,newText:`        ANONKEY "YOUR_ANON_KEY"
`}]}):Ve.jwtRole(i)==="service_role"||Ve.SUPABASE_SECRET_RE.test(i)||!Ve.JWT_RE.test(i)&&!i.startsWith("sb_publishable_")&&this.reportError("KL3057",`ANONKEY in DATA "${e.name}" does not look like a Supabase anon key (a JWT starting "eyJ" or an sb_publishable_ key): copy the anon/public key from Supabase \u2192 Settings \u2192 API`,r?.span??e.span);let a=w(e.props,"PUBLIC"),s=a!==void 0&&(a.value===!0||typeof a.value=="string"&&a.value.trim().toUpperCase()==="TRUE"),o=e.fields.filter(f=>f.private);s&&o.length>0&&this.reportError("KL3058",`DATA "${e.name}" is PUBLIC TRUE (anonymous reads) but declares PRIVATE field(s) ${o.map(f=>`"${f.name}"`).join(", ")}: public reads would expose client data to the world. Remove PUBLIC (row-level security then restricts reads to signed-in roles), or remove PRIVATE.`,a?.span??e.span,a===void 0?void 0:{description:"Remove PUBLIC TRUE (reads stay restricted to signed-in roles)",edits:[{line:a.span.line,column:1,endLine:a.span.line+1,endColumn:1,newText:""}]});let l=w(e.props,"SUBMIT");l!==void 0&&typeof l.value=="string"&&l.value.trim().toLowerCase()==="pr"&&this.reportError("KL3036",`DATA "${e.name}" uses SUBMIT "pr" on the Supabase backend: use SUBMIT "queue" (records arrive as pending for the owner to approve)`,l.span,{description:'Change SUBMIT to "queue"',edits:[{line:l.span.line,column:l.span.column,endLine:l.span.endLine,endColumn:l.span.endColumn,newText:'SUBMIT "queue"'}]});let c=typeof l?.value=="string"?l.value.trim().toLowerCase():"",d=e.fields.filter(f=>f.encrypted),p=w(e.props,"SEALKEY"),u=typeof p?.value=="string"&&p.value.trim()!=="";c==="queue"&&d.length>0&&!u&&this.reportError("KL3058",`DATA "${e.name}" takes public queue submissions but declares ENCRYPTED field(s) ${d.map(f=>`"${f.name}"`).join(", ")} with no SEALKEY: customers cannot encrypt to your password, so their values would be refused as locked. Add SEALKEY "<owner public key>" (run kelik db sealkey to create one; submissions then seal to you), or drop ENCRYPTED \u2014 PRIVATE alone still restricts reads to signed-in roles via row-level security.`,d[0]?.span??e.span,{description:"Add a SEALKEY placeholder (replace with the owner's seal public key)",edits:[{line:e.span.line+1,column:1,endLine:e.span.line+1,endColumn:1,newText:`        SEALKEY "YOUR_SEAL_PUBLIC_KEY"
`}]})}checkDataStats(e,n){let r=w(e.props,"SUM"),i=w(e.props,"COUNT"),a=w(e.props,"RECENT"),s=o=>o!==void 0&&(o.value===!0||typeof o.value=="string"&&o.value.trim().toUpperCase()==="TRUE");if(r===void 0&&!s(i)&&!s(a)&&this.reportError("KL3075",`DATASTATS "${e.table}" requests no statistics: add SUM "total" (comma-separated NUMBER/MONEY fields), COUNT TRUE, or RECENT TRUE`,e.span,{description:"Add COUNT TRUE to the DATASTATS block",edits:[{line:e.span.line+1,column:1,endLine:e.span.line+1,endColumn:1,newText:`        COUNT TRUE
`}]}),r!==void 0){let o=(typeof r.value=="string"?r.value:"").split(",").map(l=>l.trim()).filter(l=>l!=="");o.length===0&&this.reportError("KL3075",`SUM in DATASTATS "${e.table}" names no fields: write SUM "total" naming NUMBER or MONEY fields of DATA "${e.table}"`,r.span);for(let l of o){let c=n.fields.find(p=>p.name===l),d=n.fields.filter(p=>["NUMBER","MONEY"].includes(p.type.toUpperCase()));if(c===void 0){let p=ne(l,d.map(u=>u.name));this.reportError("KL3075",`SUM names "${l}" in DATASTATS "${e.table}", which is not a field of DATA "${e.table}"${p?`: did you mean "${p}"?`:`: numeric fields are ${d.map(u=>u.name).join(", ")||"none \u2014 add a NUMBER or MONEY field first"}`}`,r.span,p===null?void 0:this.replacePropFix(r,o.map(u=>u===l?p:u).join(","),`Sum "${p}" instead`))}else if(!["NUMBER","MONEY"].includes(c.type.toUpperCase())){let p=d[0]?.name;this.reportError("KL3075",`SUM field "${l}" in DATASTATS "${e.table}" is ${c.type}: only NUMBER and MONEY fields can be summed`,r.span,p===void 0?void 0:this.replacePropFix(r,o.map(u=>u===l?p:u).join(","),`Sum "${p}" instead`))}}}for(let[o,l]of[[i,"COUNT"],[a,"RECENT"]])o!==void 0&&o.value!==!0&&o.value!==!1&&!(typeof o.value=="string"&&["TRUE","FALSE"].includes(o.value.trim().toUpperCase()))&&this.reportError("KL3075",`Invalid ${l} "${String(o.value)}" in DATASTATS "${e.table}": expected TRUE or FALSE`,o.span)}checkSqlTable(e){let n=e.backend==="mysql"?"MYSQL":"POSTGRES",r=(e.apiUrl??"").trim();if(r==="")this.reportError("KL3073",`DATA "${e.name}" uses the ${e.backend} backend but names no API: write DATA "${e.name}" ${n} "https://api.example.com" (the base URL of the generated API), or add a "sql" entry to kelik.json. Generate everything with: kelik db create --backend ${e.backend}`,e.span,{description:"Add the generated-API base URL to the DATA line",edits:[{line:e.span.line,column:e.span.column+6+e.name.length+1,endLine:e.span.line,endColumn:e.span.column+6+e.name.length+1,newText:` ${n} "https://api.example.com"`}]});else{let u=!1;try{let f=new URL(r),h=["localhost","127.0.0.1","::1"].includes(f.hostname);u=f.protocol==="https:"||f.protocol==="http:"&&h}catch{u=!1}u||this.reportError("KL3073",`Invalid ${e.backend} API URL "${r}" in DATA "${e.name}": expected an https URL like "https://api.example.com" (the generated API's base URL \u2014 never a database connection string; credentials live only in the API's environment)`,e.apiSpan??e.span)}let i=w(e.props,"PUBLIC"),a=i!==void 0&&(i.value===!0||typeof i.value=="string"&&i.value.trim().toUpperCase()==="TRUE"),s=e.fields.filter(u=>u.private);a&&s.length>0&&this.reportError("KL3074",`DATA "${e.name}" is PUBLIC TRUE (anonymous reads) but declares PRIVATE field(s) ${s.map(u=>`"${u.name}"`).join(", ")}: the generated API would have to expose client data to anonymous readers. Remove PUBLIC (reads then require sign-in), or remove PRIVATE.`,i?.span??e.span,i===void 0?void 0:{description:"Remove PUBLIC TRUE (reads stay restricted to signed-in users)",edits:[{line:i.span.line,column:1,endLine:i.span.line+1,endColumn:1,newText:""}]});let o=w(e.props,"SUBMIT");o!==void 0&&typeof o.value=="string"&&o.value.trim().toLowerCase()==="pr"&&this.reportError("KL3074",`DATA "${e.name}" uses SUBMIT "pr" on the ${e.backend} backend: use SUBMIT "queue" (records arrive as pending for the owner to approve)`,o.span,{description:'Change SUBMIT to "queue"',edits:[{line:o.span.line,column:o.span.column,endLine:o.span.endLine,endColumn:o.span.endColumn,newText:'SUBMIT "queue"'}]});let l=typeof o?.value=="string"?o.value.trim().toLowerCase():"",c=e.fields.filter(u=>u.encrypted),d=w(e.props,"SEALKEY"),p=typeof d?.value=="string"&&d.value.trim()!=="";l==="queue"&&c.length>0&&!p&&this.reportError("KL3074",`DATA "${e.name}" takes public queue submissions but declares ENCRYPTED field(s) ${c.map(u=>`"${u.name}"`).join(", ")} with no SEALKEY: customers cannot encrypt to your password, so their values would be refused as locked. Add SEALKEY "<owner public key>" (submissions then seal to you), or drop ENCRYPTED \u2014 PRIVATE alone still restricts reads to signed-in users via the API.`,c[0]?.span??e.span)}checkActionsAndPayments(e,n){let r=new Set;for(let i of e.actions){/^[a-z][a-z0-9-]*$/.test(i.name)||this.reportError("KL3059",`Invalid ACTION name "${i.name}": action names become Postgres function names (kelik_<name>), so use lowercase letters, digits and hyphens, starting with a letter`,i.span),r.has(i.name)&&this.reportError("KL3059",`Duplicate ACTION "${i.name}": each action name may be declared once`,i.span),r.add(i.name),this.checkUnknownProps(i.props,new Set(["TABLE","DECREMENT","BY","INSERT"]),`ACTION "${i.name}"`),this.checkDuplicateProps(i.props,`ACTION "${i.name}"`);let a=w(i.props,"TABLE"),s=typeof a?.value=="string"?a.value:"",o=n.get(s);if(o===void 0){this.reportError("KL3059",`ACTION "${i.name}" has no valid TABLE: add TABLE "menu" naming a Supabase DATA table whose stock it decrements`,a?.span??i.span);continue}if(o.backend!=="supabase"){this.reportError("KL3059",`ACTION "${i.name}" targets DATA "${s}" on the GitHub backend: transactional RPCs need Postgres. Switch DATA "${s}" to SUPABASE.`,a?.span??i.span);continue}let l=w(i.props,"DECREMENT"),c=typeof l?.value=="string"?l.value:"",d=o.fields.find(u=>u.name===c);(d===void 0||!["NUMBER","MONEY"].includes(d.type.toUpperCase()))&&this.reportError("KL3059",`ACTION "${i.name}" must DECREMENT a NUMBER or MONEY field of DATA "${s}" (found "${c||"none"}"): add DECREMENT "stock" with a matching FIELD "stock" NUMBER`,l?.span??i.span);let p=w(i.props,"INSERT");if(p!==void 0){let u=typeof p.value=="string"?p.value:"",f=n.get(u);(f===void 0||f.backend!=="supabase")&&this.reportError("KL3059",`ACTION "${i.name}" INSERT "${u}" names no Supabase DATA table: the inserted row must land in a Supabase table in the same transaction`,p.span)}}for(let i of e.payments){i.provider.trim().toLowerCase()!=="stripe"&&this.reportError("KL3061",`PAYMENT "${i.provider}" is not supported: the only payment provider is "stripe" (Stripe Payment Links \u2014 card data stays on Stripe)`,i.span),this.checkUnknownProps(i.props,new Set(["SUCCESS"]),"PAYMENT"),i.links.length===0&&this.reportError("KL3061",'PAYMENT "stripe" declares no LINK: add LINK "https://buy.stripe.com/..." with a Payment Link from the Stripe dashboard',i.span);for(let a of i.links)/^https:\/\/(buy|checkout)\.stripe\.com\//.test(a.url)||this.reportError("KL3061",`PAYMENT LINK "${a.url}" is not a Stripe Payment Link: expected https://buy.stripe.com/... (create one in the Stripe dashboard \u2192 Payment Links)`,a.span),a.amount!==""&&!/^\d+(\.\d{1,2})?$/.test(a.amount)&&this.reportError("KL3061",`PAYMENT LINK amount "${a.amount}" is not a price: write LINK "20" "https://buy.stripe.com/..." (amount in major units, e.g. pounds)`,a.span)}e.body!==null&&se(e.body.children,i=>{if(i.kind==="Call"){if(!r.has(i.action)){let s=ne(i.action,[...r]);this.reportError("KL3059",`CALL "${i.action}" names no ACTION block${s?`: did you mean "${s}"?`:`: declare ACTION "${i.action}" first (its TABLE/DECREMENT props become a Postgres RPC)`}`,i.span,s===null?void 0:{description:`Call ACTION "${s}" instead`,edits:[{line:i.span.line,column:i.span.column+6,endLine:i.span.line,endColumn:i.span.column+6+i.action.length,newText:s}]})}let a=w(i.props,"QTY");a!==void 0&&(typeof a.value!="string"||!/^\d+$/.test(a.value.trim())||Number(a.value)<1)&&this.reportError("KL3059",`CALL "${i.action}" QTY must be a positive whole number`,a.span)}if(i.kind==="PayButton"){this.checkUnknownProps(i.props,new Set(["LINK","AMOUNT","ORDER","SUCCESS"]),"PAYBUTTON");let a=w(i.props,"LINK"),s=typeof a?.value=="string"?a.value:"";s!==""&&!/^https:\/\/(buy|checkout)\.stripe\.com\//.test(s)&&this.reportError("KL3061",`PAYBUTTON LINK "${s}" is not a Stripe Payment Link: expected https://buy.stripe.com/...`,a?.span??i.span),s===""&&e.payments.length===0&&this.reportError("KL3061",'PAYBUTTON has nothing to pay with: add a PAYMENT "stripe" block with a LINK, or give the PAYBUTTON its own LINK "https://buy.stripe.com/..."',i.span);let o=w(i.props,"AMOUNT");if(o!==void 0&&typeof o.value=="string"){let l=o.value.trim();[...n.values()].some(d=>d.fields.some(p=>p.name===l))||this.reportError("KL3061",`PAYBUTTON AMOUNT "${l}" names no FIELD on any DATA table: AMOUNT picks the Payment Link matching the latest record's "${l}" value`,o.span)}}})}walkNodes(e,n,r){for(let i of e)switch(i.kind){case"Leaf":{if(Ml.has(i.tag)||this.reportError("KL3001",`Unknown command "${i.tag}"`,i.span),i.props&&i.props.length>0&&(this.checkUnknownProps(i.props,i.tag==="CODE"?new Set(["SIZE","PADDING","COLOR","BACKGROUND","RADIUS","LINEHEIGHT","FONT","MARGINTOP","MARGINBOTTOM","CLASS"]):new Set(["SIZE","WEIGHT","COLOR","ALIGN","MARGINTOP","MARGINBOTTOM","FONT","CLASS"]),i.tag),this.checkDuplicateProps(i.props,i.tag),this.checkStyleValues(i.props),this.checkColourAndLengthProps(i.props,i.tag),this.checkClassRefs(i.props,i.tag)),i.accents&&i.accents.length>0){let a=0;for(let s of i.accents){if(s.text.length===0){this.reportError("KL3028",`Empty ACCENT segment in ${i.tag}: name a substring of the heading text`,s.span);continue}let o=i.text.indexOf(s.text,a);if(o<0?this.reportError("KL3028",`ACCENT segment "${s.text}" does not occur in the ${i.tag} text "${i.text}" at or after position ${a}: segments must occur in order and must not overlap`,s.span,{description:`Change the ACCENT segment to an exact substring of "${i.text}"`,edits:[{line:s.span.line,column:s.span.column,endLine:s.span.endLine,endColumn:s.span.endColumn,newText:`ACCENT "${i.text.slice(a,a+s.text.length)}" "${s.color}"`}]}):a=o+s.text.length,s.link!==void 0&&!fn(s.link)&&this.reportError("KL3003",`Invalid ACCENT LINK "${s.link}": use an http:, https:, mailto:, tel: or relative URL`,s.span),s.link!==void 0&&fn(s.link)&&this.checkLocalLink(s.link,s.span,`${i.tag} ACCENT`,l=>({description:`Change the ACCENT link to "${l}"`,edits:[{line:s.span.line,column:s.span.column,endLine:s.span.endLine,endColumn:s.span.endColumn,newText:`ACCENT "${s.text}" "${s.color}"${s.weight!==void 0?` WEIGHT "${s.weight}"`:""} LINK "${l}"`}]})),s.weight!==void 0&&!/^(bold|normal|[1-9]00)$/i.test(s.weight.trim())&&this.reportError("KL3010",`Invalid ACCENT WEIGHT "${s.weight}": expected "bold", "normal" or a weight such as "700"`,s.span),!$e(s.color)&&!Vl(s.color)){let l=(/gradient\(/i.test(s.color)?Js(s.color):pt(s.color))??"#1B5FD9";this.reportError("KL3028",`Invalid ACCENT colour "${s.color}": use a CSS colour such as "#1B5FD9" or a linear gradient such as "linear-gradient(92deg,#2EE6A8,#7C6CFF)" (spec 3.9)`,s.span,{description:`Replace "${s.color}" with "${l}"`,edits:[{line:s.span.line,column:s.span.column,endLine:s.span.endLine,endColumn:s.span.endColumn,newText:`ACCENT "${s.text}" "${l}"${s.weight!==void 0?` WEIGHT "${s.weight}"`:""}${s.link!==void 0?` LINK "${s.link}"`:""}`}]})}}}i.tag==="ITEM"&&!n.inList&&this.reportWarning("KL3010","ITEM outside LIST: items only render inside a LIST",i.span),i.tag==="CELL"&&!n.inRow&&this.reportWarning("KL3020","CELL outside ROW: cells only render inside a table ROW",i.span),n.inSidebar&&i.tag!=="H3"&&this.reportWarning("KL3020",`${i.tag} inside SIDEBAR: a sidebar holds H3 group headings and LINK chapters`,i.span);break}case"Container":{Fl.has(i.tag)||this.reportError("KL3001",`Unknown command "${i.tag}"`,i.span);let a=i.props??[];if(a.length>0&&(this.checkUnknownProps(a,qn,i.tag),this.checkDuplicateProps(a,i.tag),this.checkValueKinds(a,rt,i.tag),this.checkStyleValues(a),this.checkLayoutStyleProps(a,i.tag,i.tag),this.checkClassRefs(a,i.tag)),i.tag==="CALLBAR"){n.topLevel||this.reportWarning("KL3029","CALLBAR is not a direct child of BODY: the mobile call bar belongs at page level",i.span);let o=i.children.filter(l=>l.kind==="Link"||l.kind==="Button");(o.length<2||o.length>4)&&this.reportWarning("KL3029",`CALLBAR holds ${o.length} action(s): a call bar takes 2 to 4 LINK/BUTTON actions`,i.span);for(let l of i.children)l.kind!=="Link"&&l.kind!=="Button"&&this.reportWarning("KL3029","CALLBAR child is not a LINK or BUTTON: a call bar holds actions only",l.span)}if(i.tag==="COLUMNS"){(i.children.length<2||i.children.length>6)&&this.reportWarning("KL3025",`COLUMNS has ${i.children.length} column ${i.children.length===1?"child":"children"}: a columns row holds 2 to 6 columns (each a DIV or SECTION)`,i.span);for(let o of i.children)o.kind==="Container"&&(o.tag==="DIV"||o.tag==="SECTION")||this.reportWarning("KL3025","COLUMNS child is not a DIV or SECTION: wrap each column's content in a DIV or SECTION",o.span)}if(i.tag==="CAROUSEL"){i.children.filter(l=>l.kind==="Slide").length===0&&this.reportWarning("KL3025","CAROUSEL has no SLIDE children: add SLIDE blocks with SOURCE and ALT",i.span);for(let l of i.children)l.kind!=="Slide"&&this.reportWarning("KL3025","CAROUSEL child is not a SLIDE: a carousel holds SLIDE blocks only",l.span)}if((w(a,"BACKGROUNDIMAGE")??this.styleRuleProp(i.tag,"BACKGROUNDIMAGE"))!==void 0&&(w(a,"BGALT")??this.styleRuleProp(i.tag,"BGALT"))===void 0&&this.reportWarning("KL3027",`${i.tag} has a BACKGROUNDIMAGE but no BGALT: add BGALT "\u2026" describing the background image for screen readers and search engines`,i.span),i.tag==="ROW"&&!n.inTable&&this.reportWarning("KL3020","ROW outside TABLE: rows only render inside a TABLE",i.span),i.tag==="TABLE")for(let o of i.children)o.kind==="Container"&&o.tag==="ROW"||this.reportWarning("KL3020","TABLE child is not a ROW: wrap table content in ROW blocks of CELL leaves",o.span);if(i.tag==="SIDEBAR"){n.topLevel||this.reportWarning("KL3020","SIDEBAR is not a direct child of BODY: it renders inline instead of as the page sidebar",i.span);for(let o of i.children)o.kind==="Leaf"&&o.tag==="H3"||o.kind==="Link"||this.reportWarning("KL3020","SIDEBAR child is not H3 or LINK: a sidebar holds H3 group headings and LINK chapters",o.span)}n.inSidebar&&this.reportWarning("KL3020",`${i.tag} inside SIDEBAR: a sidebar holds H3 group headings and LINK chapters`,i.span),this.walkNodes(i.children,{inList:n.inList||i.tag==="LIST",inForm:n.inForm,inRow:i.tag==="ROW"?!0:n.inRow&&i.tag!=="TABLE",inTable:i.tag==="TABLE"?!0:n.inTable,inSidebar:i.tag==="SIDEBAR"?!0:n.inSidebar,inCarousel:i.tag==="CAROUSEL"?!0:n.inCarousel,topLevel:!1},r);break}case"Form":{this.checkForm(i),this.walkNodes(i.children,{...n,inForm:!0,topLevel:!1},r);break}case"Include":{this.reportError("KL3038",`INCLUDE "${i.path}" was not expanded: compile through the full compiler pipeline (CLI or project build) so partials resolve`,i.span);break}case"Slot":{this.reportError("KL3039",`SLOT "${i.name}" outside a LAYOUT file: slots only belong in layout BODYs, where the page content replaces them`,i.span);break}case"Pages":{this.reportWarning("KL3039",'PAGES was not expanded: it needs the project page list from kelik.json "pages" (compile through a project build)',i.span);break}case"Image":case"Link":case"Button":case"Input":case"Video":case"Slide":{this.checkPropBlock(i,n,r);break}case"Plugin":{this.checkPluginNode(i,n,r);break}case"DataTable":case"DataForm":case"DataStats":break;case"Use":{this.reportError("KL3070",`USE "${i.component}" was not expanded: compile through the full compiler pipeline so COMPONENT templates resolve`,i.span);break}case"Tabs":{this.checkColourAndLengthProps(i.props,"TABS");for(let a of i.tabs)this.walkNodes(a.children,{...n,topLevel:!1},r);break}case"Playground":{this.checkColourAndLengthProps(i.props,"PLAYGROUND");break}case"Accordion":{this.checkColourAndLengthProps(i.props,"ACCORDION");for(let a of i.items)this.walkNodes(a.children,{...n,topLevel:!1},r);break}case"Modal":{this.checkColourAndLengthProps(i.props,"MODAL"),this.walkNodes(i.children,{...n,topLevel:!1},r);break}case"Countdown":case"OpenHours":{this.checkColourAndLengthProps(i.props,i.kind.toUpperCase());break}case"Call":case"PayButton":break;case"Effect":break;default:{let a=i;this.reportError("KL3001",`Unknown command "${a.kind}"`,a.span);break}}}checkPluginNode(e,n,r){let i=this.registry?.get(e.name);if(i===void 0){this.reportError("KL3015",`Unknown plugin command ${e.name} \u2014 register the plugin or check the name`,e.span),this.walkNodes(e.children,n,r);return}let a=e.name,s=new Set(i.props.map(o=>o.name));this.checkUnknownProps(e.props,s,a),this.checkDuplicateProps(e.props,a);for(let o of i.props){let l=w(e.props,o.name);if(l===void 0){o.required&&this.reportError("KL3002",`Missing required property ${o.name} in ${a}`,e.span,Yr(e.span,o.name,a));continue}o.type==="boolean"&&typeof l.value!="boolean"?this.reportError("KL3010",`Property ${o.name} in ${a} must be a boolean (TRUE or FALSE), found a string`,l.span):o.type==="string"&&typeof l.value!="string"?this.reportError("KL3010",`Property ${o.name} in ${a} must be a string, found a boolean`,l.span):o.values!==void 0&&o.values.length>0&&typeof l.value=="string"&&!o.values.some(c=>c.toUpperCase()===l.value.trim().toUpperCase())&&this.reportError("KL3010",`Invalid value "${l.value}" for ${o.name} in ${a}: expected one of ${o.values.join(", ")}`,l.span)}if(i.check!==void 0)try{this.diagnostics.push(...i.check(e,xs))}catch(o){let l=o instanceof Error?o.message:String(o);this.reportError("KL3017",`Plugin command ${a} check() threw: ${l}`,e.span)}this.walkNodes(e.children,n,r)}checkPropBlock(e,n,r){let i=e.kind,a=i.toUpperCase();if(!Ul.has(i)){this.reportError("KL3001",`Unknown command "${a}"`,e.span);return}this.checkUnknownProps(e.props,Nl[i],a),this.checkDuplicateProps(e.props,a),this.checkValueKinds(e.props,je(i).props,a),this.checkColourAndLengthProps(e.props,a,i==="Image"?new Set(["WIDTH","HEIGHT","RADIUS"]):i==="Button"||i==="Link"?new Set(["WIDTH","RADIUS"]):new Set),this.checkClassRefs(e.props,a);for(let s of Ol[i])w(e.props,s)===void 0&&this.reportError("KL3002",`Missing required property ${s} in ${a}`,e.span,Yr(e.span,s,a));if(this.checkUrlProp(w(e.props,"URL"),a),this.checkUrlProp(w(e.props,"SOURCE"),a),i==="Link"){let s=w(e.props,"URL");s!==void 0&&typeof s.value=="string"&&fn(s.value)&&this.checkLocalLink(s.value,s.valueSpan??s.span,"LINK",o=>this.replacePropFix(s,o,`Change the link target to "${o}"`))}if(i==="Button"){let s=w(e.props,"VARIANT");if(s!==void 0){let l=typeof s.value=="string"?s.value.trim().toLowerCase():"";if(!en.includes(l)){let c=ne(l,en);this.reportError("KL3010",`Invalid VARIANT "${String(s.value)}" in BUTTON: expected one of ${en.join(", ")}`,s.span,c===null?void 0:{description:`Change VARIANT to "${c}"`,edits:[{line:s.span.line,column:s.span.column,endLine:s.span.endLine,endColumn:s.span.endColumn,newText:`VARIANT "${c}"`}]})}}let o=w(e.props,"ACTION");if(o!==void 0){let l=typeof o.value=="string"?o.value.trim().toUpperCase():"";if(Kl.has(l))l==="SUBMIT_FORM"&&!n.inForm?this.reportError("KL3004","ACTION SUBMIT_FORM only works on a BUTTON inside a FORM",o.span):l==="OPEN_CONTACT"&&!this.pageHasForm&&this.reportWarning("KL3004","ACTION OPEN_CONTACT has no FORM on this page: the button will fall back to an email link",o.span);else{let c=ne(l,An);this.reportError("KL3004",`Invalid ACTION "${String(o.value)}": only OPEN_CONTACT and SUBMIT_FORM are allowed`,o.span,c===null?void 0:{description:`Change ACTION to "${c}"`,edits:[{line:o.span.line,column:o.span.column,endLine:o.span.endLine,endColumn:o.span.endColumn,newText:`ACTION "${c}"`}]})}}}if(i==="Image"){let s=(l,c,d)=>{let p=w(e.props,l);if(p!==void 0&&typeof p.value=="string"&&!Dl(p.value,c)){let u=Ze(p.value)??d;this.reportError("KL3026",`Invalid ${l} "${p.value}" in IMAGE: expected a size such as "${d}" (px, %, em, rem, vw, vh or ch; a bare number means px)`,p.span,{description:`Change ${l} to "${u}"`,edits:[{line:p.span.line,column:p.span.column,endLine:p.span.endLine,endColumn:p.span.endColumn,newText:`${l} "${u}"`}]})}};s("WIDTH",!1,"600px"),s("HEIGHT",!0,"340px"),s("RADIUS",!1,"12px");let o=w(e.props,"POSITION");if(o!==void 0&&typeof o.value=="string"){let l=o.value.trim().toLowerCase(),c=/^[0-9.]+%\s+[0-9.]+%$/.test(l);if(!$n.includes(l)&&!c){let d=ne(l,[...$n]);this.reportError("KL3010",`Invalid POSITION "${o.value}" in IMAGE: expected one of ${$n.join(", ")}`,o.span,d===null?void 0:{description:`Change POSITION to "${d}"`,edits:[{line:o.span.line,column:o.span.column,endLine:o.span.endLine,endColumn:o.span.endColumn,newText:`POSITION "${d}"`}]})}}}if(i==="Slide"&&(n.inCarousel||this.reportWarning("KL3025","SLIDE outside CAROUSEL: slides only rotate inside a CAROUSEL (this one renders as an image with its caption)",e.span)),i==="Button"||i==="Link"){let s=w(e.props,"WIDTH");if(s!==void 0&&typeof s.value=="string"){let l=s.value.trim().toLowerCase();if(l!=="full"&&!Ae(l)&&!un(l)){let c=Ze(s.value);c!==null&&/^[+-]?[0-9.]+[a-z%]*$/i.test(s.value.trim())?this.reportError("KL3026",`Invalid WIDTH "${s.value}" in ${a}: expected "full" or a size such as "220px" (units: px, %, em, rem, vw, vh, ch)`,s.span,this.replacePropFix(s,c,`Change WIDTH to "${c}"`)):this.reportError("KL3010",`Invalid WIDTH "${s.value}" in ${a}: expected "full" or a size such as "220px"`,s.span,{description:'Change WIDTH to "full"',edits:[{line:s.span.line,column:s.span.column,endLine:s.span.endLine,endColumn:s.span.endColumn,newText:'WIDTH "full"'}]})}}let o=w(e.props,"RADIUS");if(o!==void 0&&typeof o.value=="string"&&!Ae(o.value)){let l=Ze(o.value)??"999px";this.reportError("KL3026",`Invalid RADIUS "${o.value}" in ${a}: expected a size such as "999px"`,o.span,this.replacePropFix(o,l,`Change RADIUS to "${l}"`))}}if(i==="Input"){if(!n.inForm){this.reportWarning("KL3011","INPUT outside FORM: inputs only submit inside a FORM",e.span);let l=w(e.props,"SEND");l!==void 0&&this.reportError("KL3090",`SEND "${String(l.value)}" on an INPUT outside a FORM names no destination: SEND routes a field to DESTINATIONs declared on its FORM`,l.span)}let s=w(e.props,"TYPE");if(s!==void 0){let l=typeof s.value=="string"?s.value.trim().toUpperCase():"";if(!Hl.has(l)){let c=ne(l,Cn);this.reportError("KL3008",`Invalid INPUT TYPE "${String(s.value)}": allowed types are TEXT, EMAIL, PASSWORD, NUMBER, TEL and DATE`,s.span,c===null?void 0:{description:`Change TYPE to "${c}"`,edits:[{line:s.span.line,column:s.span.column,endLine:s.span.endLine,endColumn:s.span.endColumn,newText:`TYPE "${c}"`}]})}}let o=w(e.props,"NAME");if(o!==void 0&&typeof o.value=="string"){let l=_r(o.value);r.has(l)?this.reportError("KL3013",`Duplicate generated element ID "${l}": another INPUT NAME already produces this ID`,o.span):r.set(l,o)}}}};ye(Ve,"TOKEN_RE",/\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b|github_pat_[A-Za-z0-9_]{20,}/),ye(Ve,"SUPABASE_SECRET_RE",/\bsb_secret_[A-Za-z0-9_-]{10,}\b/),ye(Ve,"JWT_RE",/\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/);var Hi=Ve;function ta(t,e,n={}){let r=new Hi(e,n);return t.page!==null&&r.analyzePage(t.page),r.diagnostics}function Ql(t){if(typeof t!="string")return!1;let e=t.trim();return!!/^[A-Za-z0-9+/]{43}=$/.test(e)}var Se={noteTable:"Records load live from GitHub. Private fields stay locked until you sign in.",noteFormDirect:"This form saves your entry to GitHub. Private fields are encrypted before they are stored.",noteFormPr:"Submissions are reviewed by the owner before they appear.",noteTableSb:"Records load live from the database. Private fields are visible only to signed-in staff.",noteFormDirectSb:"This form saves your entry to the database.",noteStats:"Live totals from your records. Private values stay locked until you sign in.",noteStatsSb:"Live totals from the database.",loadingStats:"Loading totals\u2026",noteFormQueue:"Submissions are reviewed by the owner before they appear.",loading:"Loading records\u2026",submitDefault:"Submit",addRecord:"Add record",locked:"Locked",offline:"Offline \u2014 showing last synced records.",signInToView:"Sign in to view these records.",noRecords:"No records yet.",choose:"Choose\u2026",searchPlaceholder:"Search\u2026",previous:"Previous",next:"Next",pageOf:"Page {page} of {pages}"};function Wn(t){let e=t.indexOf(".");if(e<=0)return ze(t);let n=t.slice(0,e),r=t.slice(e+1);return`${ze(n.replace(/s$/,""))} ${r.toLowerCase()}`}function ze(t){let e=t.replace(/[_-]+/g," ").trim();return e===""?t:e.charAt(0).toUpperCase()+e.slice(1)}function ec(t){return ze(t)}function Yn(t){let e=w(t.props,"TITLE");return e!==void 0&&typeof e.value=="string"&&e.value.trim()!==""?e.value:ec(t.table)}function _n(t,e){let n=w(t.props,"SUBMIT");if(n!==void 0&&typeof n.value=="string"){let r=n.value.trim().toLowerCase();return r==="pr"?"pr":r==="queue"?"queue":"direct"}return e?.submit??"direct"}function Qr(t){let e=w(t.props,"EDITABLE");return e?.value===!0||typeof e?.value=="string"&&e.value.trim().toUpperCase()==="TRUE"}function Vn(t){let e=w(t.props,"BUTTON");return e!==void 0&&typeof e.value=="string"&&e.value.trim()!==""?e.value:Se.submitDefault}function Jr(t,e){let n=w(t.props,e);return n!==void 0&&typeof n.value=="string"&&n.value.trim()!==""?n.value.trim():null}function tc(t){let e=[],n=Jr(t,"JOIN");if(n!==null)for(let u of n.split(",")){let f=u.trim().indexOf(".");f>0&&e.push({table:u.trim().slice(0,f),field:u.trim().slice(f+1)})}let r=w(t.props,"PAGE"),i=r===void 0?NaN:typeof r.value=="number"?r.value:Number(String(r.value).trim()),a=Number.isInteger(i)&&i>0?i:null,s=Jr(t,"SEARCH"),o=s===null?[]:s.split(",").map(u=>u.trim()).filter(u=>u!==""),l=null,c=Jr(t,"SORT");if(c!==null){let u=c.split(/\s+/),f=u[0],h=(u[1]??"asc").toLowerCase()==="desc"?"desc":"asc";f!==""&&(l={field:f,dir:h})}let d=null,p=Jr(t,"FILTER");if(p!==null){let u=p.indexOf("=");u>0&&(d={field:p.slice(0,u).trim(),value:p.slice(u+1).trim()})}return{joins:e,page:a,search:o,sort:l,filter:d}}var na=["owner","staff","kitchen"];function nc(t){let e=t.trim().split(/\s+/),n=(e[0]??"").toUpperCase(),r=n==="READ"?"read":n==="WRITE"?"write":n==="DELETE"?"delete":null;if(r===null)return null;let i=e.slice(1).join(" ").split(",").map(a=>a.trim().toLowerCase()).filter(a=>a!=="");return{op:r,actors:i}}function Zr(t){let e=t.fields.some(r=>r.owner),n={read:t.public?["public"]:[...na],write:[...na],delete:["owner"]};e&&(n.read.includes("owner-row")||n.read.push("owner-row"),n.write.includes("owner-row")||n.write.push("owner-row"));for(let r of t.permitProps??[])n[r.op]=[...r.actors];return n}function qi(t,e){let n=e?.backend==="supabase"||e?.backend==="mysql"||e?.backend==="postgres";if(t.kind==="DataStats")return n?Se.noteStatsSb:Se.noteStats;if(t.kind==="DataTable")return n?Se.noteTableSb:Se.noteTable;let r=_n(t,e);return r==="pr"?Se.noteFormPr:r==="queue"?Se.noteFormQueue:n?Se.noteFormDirectSb:Se.noteFormDirect}function zn(t,e){let n=[Yn(t)];if(n.push(qi(t,e)),t.kind==="DataStats"){let r=a=>{let s=w(t.props,a);return s!==void 0&&(s.value===!0||typeof s.value=="string"&&s.value.trim().toUpperCase()==="TRUE")};r("COUNT")&&n.push("Records");let i=w(t.props,"SUM");if(i!==void 0&&typeof i.value=="string")for(let a of i.value.split(",").map(s=>s.trim()).filter(s=>s!==""))n.push(`Total ${ze(a).toLowerCase()}`);return r("RECENT")&&n.push("Latest record"),n.push(Se.loadingStats),n}for(let r of e?.fields??[])t.kind==="DataForm"&&r.owner||(n.push(ze(r.name)),t.kind==="DataForm"&&(r.type==="CHOICE"&&r.choices&&n.push(...r.choices),r.relation!==void 0&&n.push(Se.choose)));if(t.kind==="DataTable"){let r=w(t.props,"JOIN");if(r!==void 0&&typeof r.value=="string")for(let i of r.value.split(",").map(a=>a.trim()).filter(a=>a!==""))n.push(Wn(i))}return t.kind==="DataForm"?n.push(Vn(t)):n.push(Se.loading),n}function hn(t){return t.actions.map(e=>({name:e.name,table:String(w(e.props,"TABLE")?.value??""),decrement:String(w(e.props,"DECREMENT")?.value??""),by:String(w(e.props,"BY")?.value??"qty")||"qty",insert:(()=>{let n=w(e.props,"INSERT")?.value;return typeof n=="string"&&n!==""?n:null})()}))}function Nt(t){return t.payments.map(e=>({provider:e.provider.trim().toLowerCase(),links:e.links.map(n=>({amount:n.amount,url:n.url})),success:(()=>{let n=w(e.props,"SUCCESS")?.value;return typeof n=="string"&&n!==""?n:null})()}))}function Xn(t){return t.label!==null&&t.label.trim()!==""?t.label:ze(t.action)}function Jn(t){return t.label!==null&&t.label.trim()!==""?t.label:"Pay now"}function ei(t){let e=w(t.props,"ROWCALLLABEL");if(e!==void 0&&typeof e.value=="string"&&e.value.trim()!=="")return e.value;let n=w(t.props,"ROWCALL");return typeof n?.value=="string"?ze(n.value):"Run"}function yt(t){let e=new Set,n=new Map;return t.body&&se(t.body.children,r=>{if(r.kind==="DataTable"){let i=w(r.props,"LIVE");i&&(i.value===!0||String(i.value).toLowerCase()==="true")&&e.add(r.table);let a=tc(r),s=n.get(r.table)??new Set;a.filter&&a.filter.field!=="status"&&s.add(a.filter.field),a.sort&&a.sort.field!=="created"&&s.add(a.sort.field);for(let o of a.search)s.add(o);n.set(r.table,s)}}),t.data.map(r=>{let i=w(r.props,"REPO"),a=w(r.props,"SUBMIT"),s=w(r.props,"SEALKEY"),o=typeof s?.value=="string"&&Ql(s.value)?s.value.trim():void 0,l=typeof a?.value=="string"?a.value.trim().toLowerCase():"",c=w(r.props,"PUBLIC"),d=w(r.props,"ANONKEY"),p=r.backend==="supabase",u=r.backend==="mysql"||r.backend==="postgres",f=c!==void 0&&(c.value===!0||String(c.value).toLowerCase()==="true"),h=w(r.props,"ROLES"),b=typeof h?.value=="string"?h.value.split(",").map(g=>g.trim().toLowerCase()).filter(g=>g!==""):void 0,m=r.props.filter(g=>g.name==="PERMIT"&&typeof g.value=="string").map(g=>nc(g.value)).filter(g=>g!==null),y=r.fields.map(g=>({name:g.name,type:g.type.toUpperCase()==="ENUM"?"CHOICE":g.type.toUpperCase(),private:g.private,required:g.required,...g.encrypted?{encrypted:!0}:{},...g.choices&&g.choices.length>0?{choices:[...g.choices]}:{},...g.relation!==void 0?{relation:g.relation}:{},...g.relation!==void 0?{onDelete:["RESTRICT","CASCADE","SETNULL"].includes((g.onDelete??"").toUpperCase())?g.onDelete.toUpperCase():"RESTRICT"}:{},...g.owner?{owner:!0}:{},...g.perUser?{perUser:!0}:{}})),x=new Set(n.get(r.name)??[]);for(let g of y)(g.relation!==void 0||g.owner)&&x.add(g.name);return{name:r.name,repo:r.repo??"",visibility:typeof i?.value=="string"&&i.value.trim().toLowerCase()==="public"?"public":"private",submit:l==="pr"?"pr":l==="queue"?"queue":"direct",...o!==void 0?{sealKey:o}:{},...p?{backend:"supabase",supabase:{url:(r.supabaseUrl??"").replace(/\/+$/,""),anonKey:typeof d?.value=="string"?d.value.trim():""},...f?{public:!0}:{},...e.has(r.name)?{live:!0}:{},...b!==void 0&&b.length>0?{roles:b}:{},permits:Zr({public:f,fields:y,permitProps:m}),...x.size>0?{indexFields:[...x].sort()}:{}}:u?{backend:r.backend,sql:{apiUrl:(r.apiUrl??"").replace(/\/+$/,"")},...f?{public:!0}:{},...b!==void 0&&b.length>0?{roles:b}:{},permits:Zr({public:f,fields:y,permitProps:m}),...x.size>0?{indexFields:[...x].sort()}:{}}:{},fields:y}})}function Zn(t){return new Map(t.map(e=>[e.name,e]))}function _t(t){return Array.isArray(t)?`[${t.map(_t).join(",")}]`:typeof t=="object"&&t!==null?`{${Object.entries(t).filter(([,n])=>n!==void 0).sort(([n],[r])=>n<r?-1:n>r?1:0).map(([n,r])=>`${JSON.stringify(n)}:${_t(r)}`).join(",")}}`:JSON.stringify(t)??"null"}function rc(t){let e={fields:t.fields.map(n=>({name:n.name,type:n.type,private:n.private,required:n.required,...n.encrypted?{encrypted:!0}:{},...n.choices&&n.choices.length>0?{choices:[...n.choices]}:{},...n.relation!==void 0?{relation:n.relation}:{},...n.onDelete!==void 0?{onDelete:n.onDelete}:{},...n.owner?{owner:!0}:{},...n.perUser?{perUser:!0}:{}})),submit:t.submit,visibility:t.visibility};if(t.backend==="supabase"&&(e.backend="supabase",e.supabaseUrl=t.supabase?.url??"",t.public&&(e.public=!0),t.live&&(e.live=!0),t.roles!==void 0&&(e.roles=[...t.roles]),t.permits!==void 0)){let n=Zr({public:t.public,fields:t.fields});_t(t.permits)!==_t(n)&&(e.permits=t.permits)}if((t.backend==="mysql"||t.backend==="postgres")&&(e.backend=t.backend,e.apiUrl=t.sql?.apiUrl??"",t.public&&(e.public=!0),t.roles!==void 0&&(e.roles=[...t.roles]),t.permits!==void 0)){let n=Zr({public:t.public,fields:t.fields});_t(t.permits)!==_t(n)&&(e.permits=t.permits)}return e}function ti(t){return xr(_t(rc(t)))}function ni(t,e){let n={tables:t.map(r=>({name:r.name,repo:r.repo,schema:ti(r),priv:r.fields.filter(i=>i.private).length,submit:r.submit,...r.backend==="supabase"||r.backend==="mysql"||r.backend==="postgres"?{backend:r.backend}:{}}))};return e?.actions&&e.actions.length>0&&(n.actions=e.actions.map(r=>r.name).sort()),e?.payments&&e.payments.length>0&&(n.payments={links:e.payments.flatMap(r=>r.links.map(i=>i.url)).sort()}),e?.functions&&e.functions.length>0&&(n.functions=e.functions.map(r=>r.name).sort()),e?.triggers&&e.triggers.length>0&&(n.triggers=e.triggers.map(r=>`${r.event} ${r.table} ${r.call}`).sort()),e?.schedules&&e.schedules.length>0&&(n.schedules=e.schedules.map(r=>`${r.name} ${r.cron}`).sort()),e?.apis&&e.apis.length>0&&(n.apis=e.apis.map(r=>`${r.table}:${r.access}`).sort()),n}function mn(t){return t.functions.map(e=>({name:e.name,table:String(w(e.props,"TABLE")?.value??""),auth:String(w(e.props,"AUTH")?.value??"required").trim().toLowerCase()==="none"?"none":"required"}))}function gn(t){return t.triggers.map(e=>({event:e.event,table:e.table,call:e.call}))}function bn(t){return t.schedules.map(e=>({name:e.name,cron:String(w(e.props,"CRON")?.value??""),call:String(w(e.props,"CALL")?.value??e.name)||e.name}))}function yn(t){return t.apis.map(e=>({table:e.table,access:e.access}))}function Ot(t){if(t.data.length===0&&t.actions.length===0&&t.payments.length===0&&t.functions.length===0&&t.triggers.length===0&&t.schedules.length===0&&t.apis.length===0)return null;let e=t.account?w(t.account.props,"LOGIN"):void 0,n=mn(t),r=gn(t),i=bn(t),a=yn(t);return{v:1,account:t.account!==null,login:typeof e?.value=="string"?e.value.trim().toLowerCase():null,tables:yt(t),actions:hn(t),payments:Nt(t),...n.length>0?{functions:n}:{},...r.length>0?{triggers:r}:{},...i.length>0?{schedules:i}:{},...a.length>0?{apis:a}:{}}}function Qn(t){return`<script type="application/json" id="kelik-data-config">${JSON.stringify(t).replace(/</g,"\\u003c")}<\/script>`}var ri=`
.kelik-data{border:1px solid rgba(127,127,127,.35);border-radius:12px;padding:18px;margin:18px 0;background:rgba(127,127,127,.06)}
.kelik-data h2{margin:0 0 6px;font-size:1.35em}
.kd-note{opacity:.75;margin:0 0 12px;font-size:.95em}
.kd-status{margin:10px 0 0;font-size:.92em;opacity:.85}
.kd-status.kd-error{color:#b3261e;opacity:1}
.kd-offline{display:inline-block;background:#8a6d00;color:#fff;border-radius:6px;padding:2px 8px;font-size:.85em;margin-bottom:8px}
.kd-tools{margin:0 0 10px}
.kd-search input{width:100%;max-width:320px}
.kd-pager{display:flex;align-items:center;gap:10px;margin-top:10px;flex-wrap:wrap}
.kd-page-note{font-size:.9em;opacity:.85}
.kd-form select,.kd-editor select{padding:8px 10px;border:1px solid rgba(127,127,127,.5);border-radius:8px;background:transparent;color:inherit;font:inherit}
.kd-signin{border:1px solid rgba(127,127,127,.35);border-radius:12px;padding:14px 18px;margin:18px 0;background:rgba(127,127,127,.06);display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end}
.kd-signin .kd-field{display:flex;flex-direction:column;gap:4px}
.kd-signin label{font-size:.85em;opacity:.8}
.kd-signin input,.kd-form input,.kd-editor input{padding:8px 10px;border:1px solid rgba(127,127,127,.5);border-radius:8px;background:transparent;color:inherit;font:inherit}
.kd-btn{padding:8px 14px;border-radius:8px;border:1px solid rgba(127,127,127,.5);background:rgba(127,127,127,.12);color:inherit;font:inherit;cursor:pointer}
.kd-btn:hover{background:rgba(127,127,127,.22)}
.kd-btn.kd-primary{background:#1b5fd9;border-color:#1b5fd9;color:#fff}
.kd-btn.kd-danger{background:#b3261e;border-color:#b3261e;color:#fff}
.kd-btn.kd-small{padding:4px 10px;font-size:.88em}
.kd-table{width:100%;border-collapse:collapse;margin:8px 0}
.kd-table th,.kd-table td{border-bottom:1px solid rgba(127,127,127,.3);padding:8px;text-align:left;vertical-align:top;overflow-wrap:anywhere}
.kd-table th{font-size:.9em;opacity:.8}
.kd-locked{opacity:.65;font-style:italic}
.kd-form .kd-field,.kd-editor .kd-field{display:flex;flex-direction:column;gap:4px;margin:0 0 10px}
.kd-form label,.kd-editor label{font-size:.9em;opacity:.85}
.kd-actions{display:flex;gap:8px;flex-wrap:wrap;margin:10px 0}
.kd-row-actions{white-space:nowrap}
.kd-signin-note{flex-basis:100%;font-size:.85em;opacity:.7;margin:0}
.kd-tools{margin:8px 0}.kd-search input{padding:8px 10px;border:1px solid rgba(127,127,127,.5);border-radius:8px;background:transparent;color:inherit;font:inherit;min-width:min(320px,100%)}
.kd-pager{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:10px 0}.kd-page-note{font-size:.9em;opacity:.8}
.kd-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin:10px 0}
.kd-stat{border:1px solid rgba(127,127,127,.35);border-radius:10px;padding:12px 14px;background:rgba(127,127,127,.08)}
.kd-stat-label{display:block;font-size:.85em;opacity:.75;margin-bottom:4px}
.kd-stat-value{display:block;font-size:1.5em;font-weight:700;line-height:1.2;overflow-wrap:anywhere}
.kd-editor .kd-field{display:flex;flex-direction:column;gap:4px;margin:0 0 10px}
@media (max-width:640px){.kd-table{display:block;overflow-x:auto;-webkit-overflow-scrolling:touch}.kd-table th,.kd-table td{padding:6px 8px;font-size:.92em;white-space:nowrap}.kelik-data{padding:14px}}
`.trim();function ii(){return ic}var ic=`(function () {
"use strict";
var cfgEl = document.getElementById("kelik-data-config");
if (!cfgEl) return;
var CFG;
try { CFG = JSON.parse(cfgEl.textContent || "{}"); } catch (e) { return; }
var API = "https://api.github.com";
/* Test hook only: a KELIK_DATA_API override is honoured solely for
   loopback mocks or api.github.com itself, so page scripts cannot
   redirect the token to another origin. */
(function () {
  var override = typeof window !== "undefined" && window.KELIK_DATA_API;
  if (typeof override !== "string" || override === "") return;
  try {
    var u = new URL(override);
    var loopback = u.hostname === "localhost" || u.hostname === "127.0.0.1" || u.hostname === "[::1]" || u.hostname === "::1";
    if (u.origin === "https://api.github.com" || loopback) API = override.replace(/\\/+$/, "");
  } catch (e) {}
})();
var TABLES = {};
(CFG.tables || []).forEach(function (t) {
  if (t && typeof t.name === "string" && typeof t.repo === "string" && /^[A-Za-z0-9_.-]+\\/[A-Za-z0-9_.-]+$/.test(t.repo) && Array.isArray(t.fields)) {
    TABLES[t.name] = t;
  }
});
var S = { token: null, keys: {}, repos: {}, data: {}, panels: [], signedIn: false, sealKeys: {}, sealPriv: {}, x25519: null, passwordOk: {}, readOnly: {}, conflicts: {}, lockTimer: null };
Object.keys(TABLES).forEach(function (name) {
  S.data[name] = { records: [], loaded: false, offline: false, error: null, needsSignIn: false, dropped: 0, queued: 0 };
});

function labelFor(name) {
  var spaced = String(name).replace(/[_-]+/g, " ").trim();
  return spaced === "" ? name : spaced.charAt(0).toUpperCase() + spaced.slice(1);
}
function el(tag, cls, text) {
  var node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined && text !== null) node.textContent = text;
  return node;
}
function b64encodeUtf8(text) {
  var bytes = new TextEncoder().encode(text);
  var bin = "";
  bytes.forEach(function (b) { bin += String.fromCharCode(b); });
  return btoa(bin);
}
function b64decodeUtf8(b64) {
  var bin = atob(String(b64).replace(/\\s/g, ""));
  var bytes = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}
function bytesToB64(bytes) {
  var bin = "";
  bytes.forEach(function (b) { bin += String.fromCharCode(b); });
  return btoa(bin);
}
function b64ToBytes(b64) {
  var bin = atob(b64);
  var bytes = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}
function newId() {
  var bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  var hex = "";
  bytes.forEach(function (b) { hex += ("0" + b.toString(16)).slice(-2); });
  return Date.now().toString(36) + "-" + hex;
}
function nowIso() { return new Date().toISOString(); }
function isEncrypted(v) {
  return v !== null && typeof v === "object" && v.k === "aes-gcm" && (v.v === undefined || v.v === 2) && typeof v.iv === "string" && v.iv.length === 16 && typeof v.ct === "string" && v.ct.length >= 24;
}
function isSealed(v) {
  return v !== null && typeof v === "object" && v.k === "sealed" && (v.v === undefined || v.v === 2) && isValidSealKey(v.epk) && typeof v.iv === "string" && v.iv.length === 16 && typeof v.ct === "string" && v.ct.length >= 24;
}
function isProtected(v) { return isEncrypted(v) || isSealed(v); }
function isMalformedProtected(v) {
  return v !== null && typeof v === "object" && (v.k === "aes-gcm" || v.k === "sealed") && !isProtected(v);
}
function isValidSealKey(text) {
  return typeof text === "string" && /^[A-Za-z0-9+/]{43}=$/.test(text.trim());
}
function splitRepo(repo) {
  var at = repo.indexOf("/");
  return { owner: repo.slice(0, at), name: repo.slice(at + 1) };
}

/* ---------------- crypto ---------------- */
/* Format v1 (legacy, decrypt-only): PBKDF2 210000 \u2192 AES-GCM key.
   Format v2: PBKDF2 600000 \u2192 HKDF-separated field/token keys,
   AES-GCM with AAD binding repo/table/record/field, padded
   plaintext. Mirrors src/data/crypto.ts exactly. */
function deriveKey(password, repo) {
  return crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]).then(function (material) {
    return crypto.subtle.deriveKey(
      { name: "PBKDF2", salt: new TextEncoder().encode("kelik-data:" + repo), iterations: 210000, hash: "SHA-256" },
      material,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );
  });
}
function deriveKeys(password, repo) {
  return crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]).then(function (material) {
    return crypto.subtle.deriveBits(
      { name: "PBKDF2", salt: new TextEncoder().encode("kelik-data:" + repo), iterations: 600000, hash: "SHA-256" },
      material,
      256
    );
  }).then(function (masterBits) {
    return crypto.subtle.importKey("raw", masterBits, "HKDF", false, ["deriveKey"]);
  }).then(function (hkdfMaterial) {
    function derive(info) {
      return crypto.subtle.deriveKey(
        { name: "HKDF", hash: "SHA-256", salt: new TextEncoder().encode("kelik-keys:" + repo), info: new TextEncoder().encode(info) },
        hkdfMaterial,
        { name: "AES-GCM", length: 256 },
        false,
        ["encrypt", "decrypt"]
      );
    }
    return Promise.all([derive("kelik-field-v2"), derive("kelik-token-v2")]).then(function (pair) {
      var legacy = null;
      return {
        repo: repo,
        fieldKey: pair[0],
        tokenKey: pair[1],
        legacyKey: function () {
          if (!legacy) legacy = deriveKey(password, repo);
          return legacy;
        }
      };
    });
  });
}
function fieldAad(repo, tableName, recordId, fieldName) {
  return new TextEncoder().encode("kelik-v2\\n" + repo + "\\n" + tableName + "\\n" + recordId + "\\n" + fieldName);
}
function padPlaintext(text) {
  var data = new TextEncoder().encode(text);
  var total = Math.max(32, Math.ceil((data.length + 4) / 32) * 32);
  var out = new Uint8Array(total);
  new DataView(out.buffer).setUint32(0, data.length, false);
  out.set(data, 4);
  return out;
}
function unpadPlaintext(bytes) {
  if (bytes.length < 4) throw new Error("padded plaintext too short");
  var len = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0, false);
  if (len > bytes.length - 4) throw new Error("padded plaintext length out of range");
  return new TextDecoder().decode(bytes.slice(4, 4 + len));
}
function encryptValue(key, text) {
  var iv = crypto.getRandomValues(new Uint8Array(12));
  return crypto.subtle.encrypt({ name: "AES-GCM", iv: iv }, key, new TextEncoder().encode(text)).then(function (ct) {
    return { k: "aes-gcm", iv: bytesToB64(iv), ct: bytesToB64(new Uint8Array(ct)) };
  });
}
function encryptValueV2(keys, table, recordId, fieldName, text) {
  var iv = crypto.getRandomValues(new Uint8Array(12));
  return crypto.subtle.encrypt({ name: "AES-GCM", iv: iv, additionalData: fieldAad(table.repo, table.name, recordId, fieldName) }, keys.fieldKey, padPlaintext(text)).then(function (ct) {
    return { k: "aes-gcm", v: 2, iv: bytesToB64(iv), ct: bytesToB64(new Uint8Array(ct)) };
  });
}
function decryptValue(key, value) {
  return crypto.subtle.decrypt({ name: "AES-GCM", iv: b64ToBytes(value.iv) }, key, b64ToBytes(value.ct)).then(function (plain) {
    return new TextDecoder().decode(plain);
  });
}
function decryptValueAny(keys, table, recordId, fieldName, value) {
  if (value.v === 2) {
    return crypto.subtle.decrypt({ name: "AES-GCM", iv: b64ToBytes(value.iv), additionalData: fieldAad(table.repo, table.name, recordId, fieldName) }, keys.fieldKey, b64ToBytes(value.ct)).then(function (plain) {
      return unpadPlaintext(new Uint8Array(plain));
    });
  }
  return keys.legacyKey().then(function (legacy) { return decryptValue(legacy, value); });
}
function makeVerifier(keys) {
  var iv = crypto.getRandomValues(new Uint8Array(12));
  return crypto.subtle.encrypt({ name: "AES-GCM", iv: iv, additionalData: new TextEncoder().encode("kelik-verifier\\n" + keys.repo) }, keys.fieldKey, padPlaintext("kelik-verifier-v2")).then(function (ct) {
    return { k: "aes-gcm", v: 2, iv: bytesToB64(iv), ct: bytesToB64(new Uint8Array(ct)) };
  });
}
function checkVerifier(keys, verifier) {
  if (!verifier || verifier.v !== 2) return Promise.resolve(false);
  return crypto.subtle.decrypt({ name: "AES-GCM", iv: b64ToBytes(verifier.iv), additionalData: new TextEncoder().encode("kelik-verifier\\n" + keys.repo) }, keys.fieldKey, b64ToBytes(verifier.ct)).then(function (plain) {
    return unpadPlaintext(new Uint8Array(plain)) === "kelik-verifier-v2";
  }).catch(function () { return false; });
}
function passwordPolicyError(password) {
  if (typeof password !== "string" || password.length < 10) return "Use a password of at least 10 characters \u2014 it protects every PRIVATE field.";
  if (/^(.)\\1+$/.test(password)) return "That password is one repeated character; choose something less guessable.";
  var common = { "password123": 1, "1234567890": 1, "qwerty1234": 1, "letmein123": 1, "admin12345": 1, "iloveyou12": 1, "football12": 1, "sunshine12": 1, "princess12": 1, "welcome123": 1 };
  if (common[password.toLowerCase()]) return "That password is on common-password lists; choose something less guessable.";
  return null;
}

/* Sealed-box crypto (PR submissions): X25519 ephemeral keypair +
   HKDF-SHA256 (salt "kelik-seal:<repo>", info "kelik-sealed-field")
   + AES-GCM-256, mirroring src/data/crypto.ts exactly. */
function x25519Available() {
  if (S.x25519) return S.x25519;
  S.x25519 = crypto.subtle.generateKey({ name: "X25519" }, false, ["deriveBits"]).then(function () {
    return true;
  }).catch(function () {
    return false;
  });
  return S.x25519;
}
function importSealPublic(b64) {
  return crypto.subtle.importKey("raw", b64ToBytes(b64.trim()), { name: "X25519" }, false, []);
}
function importSealPrivate(b64) {
  // WebCrypto imports X25519 private keys via PKCS#8; the DER
  // prefix is fixed, the raw 32-byte scalar follows it.
  var prefix = [0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x6e, 0x04, 0x22, 0x04, 0x20];
  var raw = b64ToBytes(b64.trim());
  var der = new Uint8Array(prefix.length + raw.length);
  der.set(prefix, 0);
  der.set(raw, prefix.length);
  return crypto.subtle.importKey("pkcs8", der, { name: "X25519" }, false, ["deriveBits"]);
}
function deriveSealPublicB64(privateB64) {
  // X25519(private, base point u=9) is the public key.
  var basePoint = new Uint8Array(32);
  basePoint[0] = 9;
  return importSealPrivate(privateB64).then(function (privateKey) {
    return importSealPublic(bytesToB64(basePoint)).then(function (baseKey) {
      return crypto.subtle.deriveBits({ name: "X25519", public: baseKey }, privateKey, 256);
    });
  }).then(function (bits) {
    return bytesToB64(new Uint8Array(bits));
  });
}
function sealAesKey(shared, repo, v2) {
  return crypto.subtle.importKey("raw", shared, "HKDF", false, ["deriveKey"]).then(function (material) {
    return crypto.subtle.deriveKey(
      { name: "HKDF", hash: "SHA-256", salt: new TextEncoder().encode("kelik-seal:" + repo), info: new TextEncoder().encode(v2 ? "kelik-sealed-field-v2" : "kelik-sealed-field") },
      material,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );
  });
}
function sealValue(sealKeyB64, table, recordId, fieldName, text) {
  return importSealPublic(sealKeyB64).then(function (ownerPublic) {
    return crypto.subtle.generateKey({ name: "X25519" }, true, ["deriveBits"]).then(function (ephemeral) {
      return crypto.subtle.deriveBits({ name: "X25519", public: ownerPublic }, ephemeral.privateKey, 256).then(function (shared) {
        return sealAesKey(shared, table.repo, true).then(function (key) {
          var iv = crypto.getRandomValues(new Uint8Array(12));
          return crypto.subtle.encrypt({ name: "AES-GCM", iv: iv, additionalData: fieldAad(table.repo, table.name, recordId, fieldName) }, key, padPlaintext(text)).then(function (ct) {
            return crypto.subtle.exportKey("raw", ephemeral.publicKey).then(function (epk) {
              return { k: "sealed", v: 2, epk: bytesToB64(new Uint8Array(epk)), iv: bytesToB64(iv), ct: bytesToB64(new Uint8Array(ct)) };
            });
          });
        });
      });
    });
  });
}
function unsealValue(privateB64, table, recordId, fieldName, value) {
  return importSealPrivate(privateB64).then(function (privateKey) {
    return importSealPublic(value.epk).then(function (ephemeralPublic) {
      return crypto.subtle.deriveBits({ name: "X25519", public: ephemeralPublic }, privateKey, 256);
    });
  }).then(function (shared) {
    return sealAesKey(shared, table.repo, value.v === 2);
  }).then(function (key) {
    var params = value.v === 2
      ? { name: "AES-GCM", iv: b64ToBytes(value.iv), additionalData: fieldAad(table.repo, table.name, recordId, fieldName) }
      : { name: "AES-GCM", iv: b64ToBytes(value.iv) };
    return crypto.subtle.decrypt(params, key, b64ToBytes(value.ct));
  }).then(function (plain) {
    return value.v === 2 ? unpadPlaintext(new Uint8Array(plain)) : new TextDecoder().decode(plain);
  });
}
function fetchSealKey(table) {
  // A SEALKEY pin compiled into the page outranks schema.json: if
  // the published key differs from the pin, sealing is refused
  // (someone with repo write access may have swapped the key).
  var pin = isValidSealKey(table.sealKey) ? table.sealKey.trim() : null;
  if (S.sealKeys[table.repo]) return Promise.resolve(S.sealKeys[table.repo]);
  return getFile(table.repo, "schema.json").then(function (file) {
    var published = null;
    if (file) {
      try {
        var parsed = JSON.parse(file.text);
        if (isValidSealKey(parsed.sealKey)) published = parsed.sealKey.trim();
      } catch (e) {}
    }
    if (pin && published && published !== pin) {
      throw new Error("The seal key published for " + table.repo + " does not match the seal key pinned in this page. Refusing to seal \u2014 the owner should check schema.json for tampering.");
    }
    var chosen = pin || published;
    if (chosen) S.sealKeys[table.repo] = chosen;
    return chosen;
  }).catch(function (err) {
    if (err && /does not match the seal key pinned/.test(err.message)) throw err;
    return pin;
  });
}
var SEAL_UNAVAILABLE = "This browser cannot seal private fields (WebCrypto X25519 is unavailable), so this submission was not sent \u2014 private details are never sent unsealed. Sign in and submit directly, or use a newer browser.";
function buildSealedRecord(table, values) {
  var needsSeal = table.fields.some(function (f) {
    var v = values[f.name];
    return f.private && v !== undefined && v !== null && String(v) !== "";
  });
  var sealKeyPromise = needsSeal
    ? x25519Available().then(function (ok) {
        if (!ok) throw new Error(SEAL_UNAVAILABLE);
        return fetchSealKey(table);
      }).then(function (sealKey) {
        if (!sealKey) {
          throw new Error("This form cannot accept private fields yet: the database has no published seal key. The owner can add one with kelik db create or kelik db sealkey --regen. Nothing was sent.");
        }
        return sealKey;
      })
    : Promise.resolve(null);
  return sealKeyPromise.then(function (sealKey) {
    var fields = {};
    var chain = Promise.resolve();
    var id = newId();
    table.fields.forEach(function (f) {
      chain = chain.then(function () {
        var text = values[f.name] === undefined || values[f.name] === null ? "" : String(values[f.name]);
        if (f.private && text !== "") {
          return sealValue(sealKey, table, id, f.name, text).then(function (sealed) { fields[f.name] = sealed; });
        }
        fields[f.name] = text;
      });
    });
    return chain.then(function () {
      var ts = nowIso();
      return { id: id, created: ts, updated: ts, rev: 1, fields: fields };
    });
  });
}
function countSealedPending(table, records) {
  var names = table.fields.filter(function (f) { return f.private; }).map(function (f) { return f.name; });
  if (names.length === 0) return 0;
  return records.filter(function (r) {
    return names.some(function (name) { return isSealed(r.fields[name]); });
  }).length;
}

/* ---------------- GitHub API ---------------- */
function api(method, path, body) {
  var headers = { "Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" };
  if (S.token) headers["Authorization"] = "Bearer " + S.token;
  var opts = { method: method, headers: headers };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    opts.body = JSON.stringify(body);
  }
  return fetch(API + path, opts).then(function (res) {
    if (res.status === 404) { var e404 = new Error("not-found"); e404.status = 404; throw e404; }
    if (!res.ok) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        var remaining = res.headers.get("x-ratelimit-remaining");
        var retryAfter = res.headers.get("retry-after");
        var reset = res.headers.get("x-ratelimit-reset");
        var rateLimited = res.status === 429 || (res.status === 403 && (remaining === "0" || retryAfter !== null));
        var retryAfterSec = null;
        if (retryAfter !== null && /^\\d+$/.test(retryAfter)) retryAfterSec = Number(retryAfter);
        else if (rateLimited && reset !== null && /^\\d+$/.test(reset)) retryAfterSec = Math.max(0, Number(reset) - Math.floor(Date.now() / 1000));
        var err = new Error(rateLimited
          ? "GitHub rate limit reached" + (retryAfterSec !== null ? " \u2014 try again in about " + retryAfterSec + "s" : "")
          : "GitHub API " + res.status + (data && data.message ? ": " + data.message : ""));
        err.status = res.status;
        err.rateLimited = rateLimited;
        err.retryAfterSec = retryAfterSec;
        throw err;
      });
    }
    return res.json();
  }, function (networkErr) {
    var err = new Error("Network error \u2014 you appear to be offline.");
    err.status = 0;
    err.network = true;
    throw err;
  });
}
function getRepo(repo) {
  var r = splitRepo(repo);
  return api("GET", "/repos/" + r.owner + "/" + r.name).then(function (d) {
    return {
      fullName: d.full_name,
      private: !!d.private,
      defaultBranch: d.default_branch || "main",
      permissions: d.permissions ? { push: d.permissions.push === true, pull: d.permissions.pull === true } : null
    };
  });
}
function getFile(repo, path, ref) {
  var r = splitRepo(repo);
  return api("GET", "/repos/" + r.owner + "/" + r.name + "/contents/" + path + (ref ? "?ref=" + encodeURIComponent(ref) : ""))
    .then(function (d) {
      if (d.encoding !== undefined && d.encoding !== "base64") {
        var tooBig = new Error(path + " is too large for the GitHub Contents API; refusing to treat it as empty");
        tooBig.status = 413;
        throw tooBig;
      }
      if ((!d.content) && (d.size || 0) > 0) {
        var empty = new Error(path + " returned no content but reports " + d.size + " bytes; refusing to treat it as empty");
        empty.status = 413;
        throw empty;
      }
      return { text: b64decodeUtf8(d.content || ""), sha: d.sha };
    })
    .catch(function (err) { if (err.status === 404) return null; throw err; });
}
function putFile(repo, path, text, message, sha, branch) {
  var r = splitRepo(repo);
  var body = { message: message, content: b64encodeUtf8(text) };
  if (sha) body.sha = sha;
  if (branch) body.branch = branch;
  return api("PUT", "/repos/" + r.owner + "/" + r.name + "/contents/" + path, body).then(function (d) {
    return { sha: d.content && d.content.sha };
  });
}
/* Hardened parsing: repository JSON is attacker-controlled in the
   PR flow. Records are sanitized (inert ids, schema fields only,
   scalar-or-ciphertext values, size caps) and malformed files fail
   closed instead of reading as empty. Mirrors schema.ts. */
var RECORD_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
function sanitizeRecord(raw, table) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  if (typeof raw.id !== "string" || !RECORD_ID_RE.test(raw.id)) return null;
  if (!raw.fields || typeof raw.fields !== "object" || Array.isArray(raw.fields)) return null;
  var known = {};
  table.fields.forEach(function (f) { known[f.name] = f; });
  var fields = {};
  var keys = Object.keys(raw.fields);
  for (var i = 0; i < keys.length; i++) {
    var key = keys[i];
    if (key === "__proto__" || key === "constructor" || key === "prototype") continue;
    var field = known[key];
    if (!field) continue;
    var value = raw.fields[key];
    if (value === null || value === undefined) { fields[key] = ""; continue; }
    if (typeof value === "string") { fields[key] = value.slice(0, 10000); continue; }
    if (typeof value === "number" || typeof value === "boolean") { fields[key] = String(value); continue; }
    if (isProtected(value)) {
      if (!field.private) return null;
      fields[key] = value;
      continue;
    }
    return null;
  }
  var rev = typeof raw.rev === "number" && isFinite(raw.rev) && raw.rev >= 0 ? Math.floor(raw.rev) : 0;
  var record = {
    id: raw.id,
    created: typeof raw.created === "string" ? raw.created.slice(0, 40) : "",
    updated: typeof raw.updated === "string" ? raw.updated.slice(0, 40) : "",
    rev: rev,
    fields: raw.deleted === true ? {} : fields
  };
  if (raw.deleted === true) record.deleted = true;
  return record;
}
function parseTableFile(text, table) {
  if (text.length > 4000000) throw new Error("data/" + table.name + ".json is too large; refusing to load it");
  var parsed;
  try { parsed = JSON.parse(text); } catch (e) {
    throw new Error("data/" + table.name + ".json is not valid JSON; refusing to treat it as empty");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("data/" + table.name + ".json is not a Kelik table file");
  if (parsed.kelikData !== undefined && parsed.kelikData !== 1) throw new Error("data/" + table.name + ".json has an unsupported format version");
  var rawRecords = Array.isArray(parsed.records) ? parsed.records : [];
  if (rawRecords.length > 5000) throw new Error("data/" + table.name + ".json holds too many records");
  var records = [];
  var dropped = 0;
  var byId = Object.create(null);
  rawRecords.forEach(function (raw) {
    var record = sanitizeRecord(raw, table);
    if (!record) { dropped += 1; return; }
    if (byId[record.id]) {
      var existing = byId[record.id];
      byId[record.id] = compareRecords(existing, record) >= 0 ? existing : record;
      return;
    }
    byId[record.id] = record;
    records.push(record);
  });
  records = records.map(function (r) { return byId[r.id]; });
  return { kelikData: 1, table: table.name, records: records, dropped: dropped };
}
function canonicalJson(value) {
  if (Array.isArray(value)) return "[" + value.map(canonicalJson).join(",") + "]";
  if (value !== null && typeof value === "object") {
    var keys = Object.keys(value).filter(function (k) { return value[k] !== undefined; }).sort();
    return "{" + keys.map(function (k) { return JSON.stringify(k) + ":" + canonicalJson(value[k]); }).join(",") + "}";
  }
  var s = JSON.stringify(value);
  return s === undefined ? "null" : s;
}
function recordContentHash(record) {
  var canonical = canonicalJson({ created: record.created, deleted: record.deleted === true, fields: record.fields });
  var hash = 0x811c9dc5;
  for (var i = 0; i < canonical.length; i++) {
    hash ^= canonical.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return ("0000000" + (hash >>> 0).toString(16)).slice(-8);
}
function compareRecords(a, b) {
  var revA = a.rev || 0;
  var revB = b.rev || 0;
  if (revA !== revB) return revA - revB;
  if (a.updated !== b.updated) return a.updated < b.updated ? -1 : 1;
  var hashA = recordContentHash(a);
  var hashB = recordContentHash(b);
  return hashA === hashB ? 0 : hashA < hashB ? -1 : 1;
}
function mergeRecords(a, b) {
  var byId = Object.create(null);
  var conflicts = [];
  a.concat(b).forEach(function (r) {
    var existing = byId[r.id];
    if (!existing) { byId[r.id] = r; return; }
    var cmp = compareRecords(existing, r);
    if (cmp === 0) return;
    var kept = cmp > 0 ? existing : r;
    var droppedRec = cmp > 0 ? r : existing;
    if ((kept.rev || 0) === (droppedRec.rev || 0) && recordContentHash(kept) !== recordContentHash(droppedRec)) {
      conflicts.push({ id: r.id, kept: kept, dropped: droppedRec });
    }
    byId[r.id] = kept;
  });
  var records = Object.keys(byId).map(function (k) { return byId[k]; }).sort(function (x, y) {
    if (x.created !== y.created) return x.created < y.created ? -1 : 1;
    return x.id < y.id ? -1 : x.id > y.id ? 1 : 0;
  });
  records._conflicts = conflicts;
  return records;
}
function assertWriteAllowed(table) {
  var hasPrivate = table.fields.some(function (f) { return f.private; });
  if (!hasPrivate) return Promise.resolve();
  return getRepo(table.repo).then(function (info) {
    S.repos[table.repo] = info;
    if (!info.private) {
      throw new Error("Repository " + table.repo + " is public but table \\"" + table.name + "\\" declares PRIVATE fields. Refusing to write \u2014 make the repository private on GitHub.");
    }
    if (info.permissions && info.permissions.push === false) {
      S.readOnly[table.repo] = true;
      throw new Error("Your GitHub token has read-only access to " + table.repo + ", so changes cannot be saved.");
    }
  });
}
function writeTable(table, records, message) {
  var path = "data/" + table.name + ".json";
  var pending = records;
  function attempt(n) {
    return getFile(table.repo, path).then(function (current) {
      var base = current ? parseTableFile(current.text, table).records : [];
      var mergedRecords = mergeRecords(base, pending);
      var conflicts = mergedRecords._conflicts || [];
      var merged = { kelikData: 1, table: table.name, records: mergedRecords };
      return putFile(table.repo, path, JSON.stringify(merged, null, 2) + "\\n", message, current && current.sha).then(function () {
        merged._conflicts = conflicts;
        return merged;
      }).catch(function (err) {
        if ((err.status === 409 || err.status === 422) && n < 2) {
          pending = merged.records;
          return attempt(n + 1);
        }
        throw err;
      });
    });
  }
  return assertWriteAllowed(table).then(function () { return attempt(0); });
}
function createSubmissionPr(table, record) {
  var r = splitRepo(table.repo);
  return getRepo(table.repo).then(function (repo) {
    if (!repo.private && table.fields.some(function (f) { return f.private; })) {
      throw new Error("Repository " + table.repo + " is public but table \\"" + table.name + "\\" declares PRIVATE fields. Refusing to open a submission branch \u2014 make the repository private on GitHub.");
    }
    var base = repo.defaultBranch;
    var branch = "kelik-submit/" + table.name + "-" + record.id;
    return api("GET", "/repos/" + r.owner + "/" + r.name + "/git/ref/heads/" + base).then(function (ref) {
      return api("POST", "/repos/" + r.owner + "/" + r.name + "/git/refs", { ref: "refs/heads/" + branch, sha: ref.object.sha }).catch(function (err) {
        if (err.status !== 422) throw err;
      });
    }).then(function () {
      var path = "data/" + table.name + ".json";
      return getFile(table.repo, path, branch).then(function (current) {
        var baseRecords = current ? parseTableFile(current.text, table).records : [];
        var merged = { kelikData: 1, table: table.name, records: mergeRecords(baseRecords, [record]) };
        return putFile(table.repo, path, JSON.stringify(merged, null, 2) + "\\n", "Add " + table.name + " record " + record.id, current && current.sha, branch);
      });
    }).then(function () {
      return api("POST", "/repos/" + r.owner + "/" + r.name + "/pulls", {
        title: "New " + table.name + " submission",
        body: "A visitor submitted a new \\"" + table.name + "\\" record through the Kelik form.\\n\\nMerge this Pull Request to accept it; close it to reject. PRIVATE fields are sealed to the owner's seal key (X25519) \u2014 this branch carries only ciphertext. They become readable when the owner signs in with the seal key or runs kelik db unseal.",
        head: branch,
        base: base
      }).catch(function (err) {
        if (err.status !== 422) throw err;
        return api("GET", "/repos/" + r.owner + "/" + r.name + "/pulls?head=" + encodeURIComponent(r.owner + ":" + branch) + "&state=open").then(function (list) {
          if (Array.isArray(list) && list[0]) return list[0];
          throw err;
        });
      });
    }).then(function (pr) {
      return { number: pr.number, htmlUrl: pr.html_url, branch: branch };
    });
  });
}

/* ---------------- cache + load ---------------- */
function cacheKey(table) { return "kelik-data-cache:" + table.repo + ":" + table.name; }
function readCache(table) {
  try {
    var raw = localStorage.getItem(cacheKey(table));
    if (!raw) return null;
    var parsed = JSON.parse(raw);
    if (!Array.isArray(parsed.records)) return null;
    var records = [];
    parsed.records.forEach(function (r) {
      var clean = sanitizeRecord(r, table);
      if (clean) records.push(clean);
    });
    return records;
  } catch (e) { return null; }
}
function writeCache(table, records) {
  try { localStorage.setItem(cacheKey(table), JSON.stringify({ syncedAt: nowIso(), records: records })); } catch (e) {}
}
function clearPrivateCaches() {
  Object.keys(TABLES).forEach(function (name) {
    var table = TABLES[name];
    if (table.fields.some(function (f) { return f.private; })) {
      try { localStorage.removeItem(cacheKey(table)); } catch (e) {}
    }
  });
}
/* Offline write queue: built records (PRIVATE values already
   encrypted) and tombstones waiting for connectivity. Replayed
   through the normal merge on the next successful load. */
function queueKey(table) { return "kelik-data-queue:" + table.repo + ":" + table.name; }
function readQueue(table) {
  try {
    var raw = localStorage.getItem(queueKey(table));
    if (!raw) return [];
    var parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    var out = [];
    parsed.forEach(function (r) {
      var clean = sanitizeRecord(r, table);
      if (clean) out.push(clean);
    });
    return out;
  } catch (e) { return []; }
}
function writeQueue(table, records) {
  try {
    if (records.length === 0) localStorage.removeItem(queueKey(table));
    else localStorage.setItem(queueKey(table), JSON.stringify(records.slice(0, 100)));
  } catch (e) {}
  S.data[table.name].queued = records.length;
}
function enqueueRecords(table, records) {
  var merged = mergeRecords(readQueue(table), records);
  writeQueue(table, merged);
  var state = S.data[table.name];
  state.records = mergeRecords(state.records, records);
  writeCache(table, state.records);
}
function replayQueue(table) {
  var queued = readQueue(table);
  S.data[table.name].queued = queued.length;
  if (queued.length === 0 || !S.signedIn) return Promise.resolve();
  return writeTable(table, queued, "Sync queued " + table.name + " changes").then(function (merged) {
    writeQueue(table, []);
    S.data[table.name].records = merged.records;
    writeCache(table, merged.records);
  }).catch(function () {
    /* still offline or refused: keep the queue for the next try */
  });
}
function loadTable(table) {
  var state = S.data[table.name];
  return getFile(table.repo, "data/" + table.name + ".json").then(function (file) {
    var parsed = file ? parseTableFile(file.text, table) : { records: [], dropped: 0 };
    state.records = mergeRecords(parsed.records, readQueue(table));
    state.dropped = parsed.dropped || 0;
    state.loaded = true;
    state.offline = false;
    state.error = null;
    state.needsSignIn = false;
    writeCache(table, state.records);
    return replayQueue(table).then(function () { return state; });
  }).catch(function (err) {
    var cached = readCache(table);
    state.loaded = true;
    state.dropped = 0;
    if (err.rateLimited) {
      state.records = cached || [];
      state.offline = !!cached;
      state.needsSignIn = false;
      state.error = err.message + (cached ? " Showing the last synced copy." : "");
    } else if (cached) {
      state.records = mergeRecords(cached, readQueue(table));
      state.offline = true;
      state.error = null;
      state.needsSignIn = false;
    } else {
      state.records = [];
      state.offline = false;
      state.needsSignIn = !S.token && (err.status === 401 || err.status === 403 || err.status === 404);
      state.error = state.needsSignIn ? null : "Could not load records (" + err.message + ").";
    }
    return state;
  });
}
function loadAll() {
  return Promise.all(Object.keys(TABLES).map(function (name) { return loadTable(TABLES[name]); }));
}

/* ---------------- records ---------------- */
function validate(table, values) {
  var errors = [];
  table.fields.forEach(function (f) {
    var text = values[f.name] === undefined || values[f.name] === null ? "" : String(values[f.name]).trim();
    if (f.required && text === "") { errors.push(labelFor(f.name) + " is required"); return; }
    if (text === "") return;
    if (f.type === "EMAIL" && !/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(text)) errors.push(labelFor(f.name) + " must be an email address");
    if (f.type === "NUMBER" && !/^[+-]?(\\d+(\\.\\d+)?|\\.\\d+)([eE][+-]?\\d+)?$/.test(text)) errors.push(labelFor(f.name) + " must be a number");
    if (f.type === "DATE" && !/^\\d{4}-\\d{2}-\\d{2}$/.test(text)) errors.push(labelFor(f.name) + " must be a date (YYYY-MM-DD)");
    if (f.type === "TEL" && !/^\\+?[0-9][0-9\\s().-]{5,19}$/.test(text)) errors.push(labelFor(f.name) + " must be a phone number");
    if (f.type === "MONEY" && !/^[\xA3$\u20AC]?\\d+(\\.\\d{1,2})?$/.test(text)) errors.push(labelFor(f.name) + " must be an amount like 4.50");
    if (f.type === "BOOL" && !/^(true|false)$/i.test(text)) errors.push(labelFor(f.name) + " must be true or false");
    if ((f.type === "CHOICE" || f.type === "ENUM") && f.choices && f.choices.length > 0 && f.choices.indexOf(text) < 0) errors.push(labelFor(f.name) + " must be one of: " + f.choices.join(", "));
    if (f.type === "URL" && (/\\s/.test(text) || (/^[a-z][a-z0-9+.-]*:/i.test(text) && !/^https?:\\/\\//i.test(text)))) errors.push(labelFor(f.name) + " must be a URL or path without spaces");
    if (f.type === "IMAGE" && (/\\s/.test(text) || !/\\.(png|jpe?g|gif|webp|svg|avif)([?#]|$)/i.test(text))) errors.push(labelFor(f.name) + " must be an image URL or path (.png, .jpg, .jpeg, .gif, .webp, .svg, .avif)");
    if (f.relation && !relatedRecord(f.relation, text)) errors.push(labelFor(f.name) + " must choose an existing " + f.relation + " record");
  });
  return errors;
}
function buildRecord(table, values, existing) {
  var keys = S.keys[table.repo];
  var id = existing ? existing.id : newId();
  var fields = {};
  var chain = Promise.resolve();
  table.fields.forEach(function (f) {
    chain = chain.then(function () {
      var text = values[f.name] === undefined || values[f.name] === null ? "" : String(values[f.name]);
      if (f.private && text !== "") {
        if (!keys) throw new Error("Sign in with your password before saving private fields.");
        if (!S.passwordOk[table.repo]) throw new Error("This password does not open the existing private data, so saving is blocked. Sign in with the correct password.");
        return encryptValueV2(keys, table, id, f.name, text).then(function (enc) { fields[f.name] = enc; });
      }
      fields[f.name] = text;
    });
  });
  return chain.then(function () {
    var ts = nowIso();
    return {
      id: id,
      created: existing ? existing.created : ts,
      updated: ts,
      rev: (existing && existing.rev ? existing.rev : 0) + 1,
      fields: fields
    };
  });
}
function displayValue(table, field, record) {
  var value = record.fields[field.name];
  if (value === undefined || value === null || value === "") return Promise.resolve("");
  if (isEncrypted(value)) {
    var keys = S.keys[table.repo];
    if (!keys) return Promise.resolve(null);
    return decryptValueAny(keys, table, record.id, field.name, value).catch(function () { return null; });
  }
  if (isSealed(value)) {
    // Sealed PR submission: readable only with the owner's seal
    // private key (normally unsealed + re-encrypted at sign-in;
    // this covers display when that commit has not happened yet).
    var sealPriv = S.sealPriv[table.repo];
    if (!sealPriv) return Promise.resolve(null);
    return unsealValue(sealPriv, table, record.id, field.name, value).catch(function () { return null; });
  }
  if (isMalformedProtected(value)) return Promise.resolve(null);
  if (field.private) {
    // Legacy plaintext PRIVATE value (pre-sealing data): show it
    // only when the sign-in password has been verified.
    return Promise.resolve(S.passwordOk[table.repo] ? String(value) : null);
  }
  return Promise.resolve(String(value));
}
function sealTable(table) {
  var keys = S.keys[table.repo];
  if (!keys || !S.token || !S.passwordOk[table.repo]) return Promise.resolve({ changed: false, sealedPending: 0 });
  var state = S.data[table.name];
  var sealPriv = S.sealPriv[table.repo];
  var changed = false;
  var failed = false;
  var chain = Promise.resolve();
  var converted = state.records.map(function (r) {
    var copy = { id: r.id, created: r.created, updated: r.updated, rev: r.rev || 0, fields: Object.assign({}, r.fields) };
    if (r.deleted) copy.deleted = true;
    return copy;
  });
  converted.forEach(function (record) {
    if (record.deleted) return;
    table.fields.forEach(function (f) {
      if (!f.private) return;
      var v = record.fields[f.name];
      if (v === undefined || v === "") return;
      if (isMalformedProtected(v)) { failed = true; return; }
      if (isSealed(v)) {
        if (!sealPriv) return;
        chain = chain.then(function () {
          return unsealValue(sealPriv, table, record.id, f.name, v).then(function (plain) {
            return encryptValueV2(keys, table, record.id, f.name, plain);
          }).then(function (enc) {
            record.fields[f.name] = enc;
            record.updated = nowIso();
            record.rev = (record.rev || 0) + 1;
            changed = true;
          }).catch(function () {
            // Wrong seal key or tampered value: fail closed \u2014 the
            // sealed value stays untouched and nothing is written
            // for this table.
            failed = true;
          });
        });
      } else if (isEncrypted(v) && v.v !== 2) {
        // Legacy v1 ciphertext: upgrade to v2 (AAD + 600k keys).
        chain = chain.then(function () {
          return decryptValueAny(keys, table, record.id, f.name, v).then(function (plain) {
            return encryptValueV2(keys, table, record.id, f.name, plain);
          }).then(function (enc) {
            record.fields[f.name] = enc;
            record.updated = nowIso();
            record.rev = (record.rev || 0) + 1;
            changed = true;
          }).catch(function () { failed = true; });
        });
      } else if (!isEncrypted(v) && typeof v === "string") {
        // Legacy plaintext PRIVATE value: encrypt it now.
        chain = chain.then(function () {
          return encryptValueV2(keys, table, record.id, f.name, v).then(function (enc) {
            record.fields[f.name] = enc;
            record.updated = nowIso();
            record.rev = (record.rev || 0) + 1;
            changed = true;
          });
        });
      }
    });
  });
  return chain.then(function () {
    if (failed || !changed) {
      return { changed: false, sealedPending: countSealedPending(table, state.records), failed: failed };
    }
    return writeTable(table, converted, "Unseal private fields in " + table.name).then(function (merged) {
      state.records = merged.records;
      writeCache(table, state.records);
      return { changed: true, sealedPending: countSealedPending(table, state.records), failed: false };
    }).catch(function (err) {
      if (err.network) {
        enqueueRecords(table, converted);
        return { changed: false, sealedPending: countSealedPending(table, state.records), failed: false, queued: true };
      }
      throw err;
    });
  });
}

/* ---------------- sign-in ---------------- */
function tokenBlobKey(repo) { return "kelik-data-token:" + repo; }
function lockoutKey(repo) { return "kelik-data-lockout:" + repo; }
function readLockout(repo) {
  try {
    var raw = localStorage.getItem(lockoutKey(repo));
    if (!raw) return { fails: 0, until: 0 };
    var parsed = JSON.parse(raw);
    return { fails: parsed.fails || 0, until: parsed.until || 0 };
  } catch (e) { return { fails: 0, until: 0 }; }
}
function recordUnlockFailure(repo) {
  var state = readLockout(repo);
  state.fails += 1;
  if (state.fails >= 3) {
    var delaySec = Math.min(Math.pow(2, state.fails - 3), 30);
    state.until = Date.now() + delaySec * 1000;
  }
  try { localStorage.setItem(lockoutKey(repo), JSON.stringify(state)); } catch (e) {}
  return state;
}
function clearLockout(repo) {
  try { localStorage.removeItem(lockoutKey(repo)); } catch (e) {}
}
function storeTokenBlob(keys, token) {
  var iv = crypto.getRandomValues(new Uint8Array(12));
  return crypto.subtle.encrypt({ name: "AES-GCM", iv: iv, additionalData: new TextEncoder().encode("kelik-token-v2\\n" + keys.repo) }, keys.tokenKey, padPlaintext(JSON.stringify({ token: token }))).then(function (ct) {
    try { localStorage.setItem(tokenBlobKey(keys.repo), JSON.stringify({ v: 2, iv: bytesToB64(iv), ct: bytesToB64(new Uint8Array(ct)) })); } catch (e) {}
  });
}
function readTokenBlob(keys) {
  var raw = null;
  try { raw = localStorage.getItem(tokenBlobKey(keys.repo)); } catch (e) {}
  if (!raw) return Promise.resolve(null);
  var blob;
  try { blob = JSON.parse(raw); } catch (e) { return Promise.reject(new Error("Saved sign-in on this device is damaged. Enter your GitHub token again.")); }
  if (blob.v === 2) {
    return crypto.subtle.decrypt({ name: "AES-GCM", iv: b64ToBytes(blob.iv), additionalData: new TextEncoder().encode("kelik-token-v2\\n" + keys.repo) }, keys.tokenKey, b64ToBytes(blob.ct)).then(function (plain) {
      return JSON.parse(unpadPlaintext(new Uint8Array(plain))).token;
    }).catch(function () {
      throw new Error("Wrong password for the saved sign-in on this device.");
    });
  }
  // Legacy v1 blob: decrypt with the v1 key; the caller migrates
  // it to v2 after the sign-in is fully verified.
  return keys.legacyKey().then(function (legacy) {
    return decryptValue(legacy, { k: "aes-gcm", iv: blob.iv, ct: blob.ct });
  }).then(function (plain) {
    return JSON.parse(plain).token;
  }).catch(function () {
    throw new Error("Wrong password for the saved sign-in on this device.");
  });
}
function fetchSchema(repo) {
  return getFile(repo, "schema.json").then(function (file) {
    if (!file) return { text: null, sha: null, verifier: null };
    var verifier = null;
    try {
      var parsed = JSON.parse(file.text);
      if (parsed && isEncrypted(parsed.verifier)) verifier = parsed.verifier;
    } catch (e) {}
    return { text: file.text, sha: file.sha, verifier: verifier };
  }).catch(function () { return { text: null, sha: null, verifier: null }; });
}
/* Prove the password opens this repo's private data: the stored
   verifier when present, else a decrypt-probe of an existing
   ciphertext. Resolves true/false; "unknown" when there is
   nothing to probe (fresh database \u2014 this password defines it). */
function verifyPassword(repo, keys, verifier) {
  if (verifier) return checkVerifier(keys, verifier);
  var probe = null;
  Object.keys(TABLES).forEach(function (name) {
    var table = TABLES[name];
    if (table.repo !== repo || probe) return;
    S.data[name].records.forEach(function (record) {
      if (probe || record.deleted) return;
      table.fields.forEach(function (f) {
        if (!probe && f.private && isEncrypted(record.fields[f.name])) {
          probe = { table: table, record: record, field: f.name, value: record.fields[f.name] };
        }
      });
    });
  });
  if (!probe) return Promise.resolve("unknown");
  return decryptValueAny(keys, probe.table, probe.record.id, probe.field, probe.value).then(function () {
    return true;
  }).catch(function () { return false; });
}
function ensureVerifier(repo, keys) {
  return fetchSchema(repo).then(function (schema) {
    if (schema.verifier || schema.text === null) return null;
    return makeVerifier(keys).then(function (verifier) {
      var parsed;
      try { parsed = JSON.parse(schema.text); } catch (e) { return null; }
      parsed.verifier = verifier;
      return putFile(repo, "schema.json", JSON.stringify(parsed, null, 2) + "\\n", "Add Kelik Data password verifier", schema.sha).catch(function () { return null; });
    });
  }).catch(function () { return null; });
}
function unlock(password, token, sealKey) {
  var repos = [];
  Object.keys(TABLES).forEach(function (name) {
    if (repos.indexOf(TABLES[name].repo) === -1) repos.push(TABLES[name].repo);
  });
  if (typeof password !== "string" || password === "") return Promise.reject(new Error("Enter your password."));
  var staged = { keys: {}, token: token || null, repos: {}, passwordOk: {}, weakPassword: false };
  var chain = Promise.resolve();
  repos.forEach(function (repo) {
    chain = chain.then(function () {
      var lockout = readLockout(repo);
      if (lockout.until > Date.now()) {
        var waitSec = Math.ceil((lockout.until - Date.now()) / 1000);
        throw new Error("Too many failed sign-in attempts. Wait about " + waitSec + "s and try again.");
      }
      return deriveKeys(password, repo).then(function (keys) {
        staged.keys[repo] = keys;
        if (staged.token) return null;
        return readTokenBlob(keys).then(function (saved) {
          if (saved) staged.token = saved;
        });
      });
    });
  });
  return chain.then(function () {
    if (!staged.token) throw new Error("Enter your GitHub token (first sign-in on this device).");
    // Password policy gates NEW saved sign-ins; a legacy saved
    // sign-in with a weak password still opens (with a warning)
    // rather than locking the owner out of their own data.
    var policyError = passwordPolicyError(password);
    var hasSaved = repos.some(function (repo) {
      try { return !!localStorage.getItem(tokenBlobKey(repo)); } catch (e) { return false; }
    });
    if (policyError && !hasSaved) throw new Error(policyError);
    if (policyError) staged.weakPassword = true;
    S.token = staged.token;
    var checks = repos.map(function (repo) {
      return getRepo(repo).then(function (info) {
        staged.repos[repo] = info;
        var hasPrivate = Object.keys(TABLES).some(function (name) {
          return TABLES[name].repo === repo && TABLES[name].fields.some(function (f) { return f.private; });
        });
        if (hasPrivate && !info.private) {
          throw new Error("Repository " + repo + " is public but a table declares PRIVATE fields. Kelik refuses to use private data with a public repository \u2014 make the repository private on GitHub.");
        }
      });
    });
    return Promise.all(checks);
  }).then(function () {
    return loadAll();
  }).then(function () {
    var verifications = repos.map(function (repo) {
      return fetchSchema(repo).then(function (schema) {
        return verifyPassword(repo, staged.keys[repo], schema.verifier).then(function (result) {
          if (result === false) {
            throw new Error("This password does not open the private data in " + repo + ". Nothing was changed \u2014 check the password and sign in again.");
          }
          staged.passwordOk[repo] = true;
        });
      });
    });
    return Promise.all(verifications);
  }).then(function () {
    // Everything verified: commit the staged sign-in.
    S.keys = staged.keys;
    S.repos = staged.repos;
    S.passwordOk = staged.passwordOk;
    repos.forEach(function (repo) {
      clearLockout(repo);
      var info = staged.repos[repo];
      S.readOnly[repo] = !!(info && info.permissions && info.permissions.push === false);
    });
    S.signedIn = true;
    var stores = repos.map(function (repo) { return storeTokenBlob(staged.keys[repo], staged.token); });
    return Promise.all(stores);
  }).then(function () {
    var provided = typeof sealKey === "string" ? sealKey.trim() : "";
    if (provided === "") return null;
    if (!isValidSealKey(provided)) {
      throw new Error("Seal key must be base64 encoding 32 bytes (see kelik db sealkey --export).");
    }
    return x25519Available().then(function (ok) {
      if (!ok) {
        throw new Error("This browser cannot unseal submissions (WebCrypto X25519 is unavailable). Use kelik db unseal or a newer browser.");
      }
      return deriveSealPublicB64(provided);
    }).then(function (derivedPublic) {
      var checks = repos.map(function (repo) {
        var table = null;
        Object.keys(TABLES).forEach(function (name) { if (TABLES[name].repo === repo) table = TABLES[name]; });
        return fetchSealKey(table).then(function (published) {
          if (published && published !== derivedPublic) {
            throw new Error("Seal key does not match the seal key published for " + repo + ". Nothing was unsealed.");
          }
          return repo;
        });
      });
      return Promise.all(checks).then(function (verified) {
        verified.forEach(function (repo) { S.sealPriv[repo] = provided; });
      });
    });
  }).then(function () {
    var replays = Object.keys(TABLES).map(function (name) { return replayQueue(TABLES[name]); });
    return Promise.all(replays);
  }).then(function () {
    var seals = Object.keys(TABLES).map(function (name) { return sealTable(TABLES[name]); });
    return Promise.all(seals);
  }).then(function (results) {
    var sealedPending = 0;
    var unsealFailed = false;
    results.forEach(function (r) {
      sealedPending += r.sealedPending || 0;
      if (r.failed) unsealFailed = true;
    });
    var verifiers = repos.map(function (repo) { return ensureVerifier(repo, S.keys[repo]); });
    return Promise.all(verifiers).then(function () {
      armAutoLock();
      renderAll();
      updateSignInBar();
      if (signInBar) {
        if (unsealFailed) {
          signInBar._status.textContent = "Signed in. Some sealed submissions could not be opened (wrong seal key or damaged data) and were left untouched.";
        } else if (sealedPending > 0) {
          signInBar._status.textContent = "Signed in. " + sealedPending + " sealed submission(s) are waiting for the owner seal key (sign in with it, or run kelik db unseal).";
        } else if (staged.weakPassword) {
          signInBar._status.textContent = "Signed in. This password is weak by current policy \u2014 change it with kelik db rotate-password.";
        }
      }
      return { signedIn: true, sealedPending: sealedPending, unsealFailed: unsealFailed, weakPassword: staged.weakPassword };
    });
  }).catch(function (err) {
    // Failed sign-in: count credential failures toward the backoff
    // (network/rate-limit failures are not the user's fault) and
    // leave no partial session behind.
    if (!err.network && !err.rateLimited) {
      repos.forEach(function (repo) { recordUnlockFailure(repo); });
    }
    S.token = null;
    S.keys = {};
    S.passwordOk = {};
    S.sealPriv = {};
    S.signedIn = false;
    throw err;
  });
}
var AUTO_LOCK_MS = 15 * 60 * 1000;
function armAutoLock() {
  if (S.lockTimer) clearTimeout(S.lockTimer);
  if (!S.signedIn) return;
  S.lockTimer = setTimeout(function () {
    lock();
    if (signInBar) signInBar._status.textContent = "Signed out automatically after 15 minutes idle.";
  }, AUTO_LOCK_MS);
}
function lock() {
  S.token = null;
  S.keys = {};
  S.sealPriv = {};
  S.passwordOk = {};
  S.signedIn = false;
  if (S.lockTimer) { clearTimeout(S.lockTimer); S.lockTimer = null; }
  clearPrivateCaches();
  renderAll();
  updateSignInBar();
}
function forgetSavedSignIn() {
  Object.keys(TABLES).forEach(function (name) {
    var repo = TABLES[name].repo;
    try { localStorage.removeItem(tokenBlobKey(repo)); } catch (e) {}
    clearLockout(repo);
  });
  lock();
}
function changePassword(oldPassword, newPassword) {
  if (!S.signedIn) return Promise.reject(new Error("Sign in first."));
  var policyError = passwordPolicyError(newPassword);
  if (policyError) return Promise.reject(new Error(policyError));
  var repos = Object.keys(S.keys);
  var chain = Promise.resolve();
  repos.forEach(function (repo) {
    chain = chain.then(function () {
      return deriveKeys(oldPassword, repo).then(function (oldKeys) {
        return fetchSchema(repo).then(function (schema) {
          return verifyPassword(repo, oldKeys, schema.verifier).then(function (ok) {
            if (ok === false) throw new Error("The current password does not open the private data in " + repo + ".");
            return deriveKeys(newPassword, repo);
          }).then(function (newKeys) {
            var tables = Object.keys(TABLES).filter(function (name) { return TABLES[name].repo === repo; });
            var tableChain = Promise.resolve();
            tables.forEach(function (name) {
              tableChain = tableChain.then(function () {
                var table = TABLES[name];
                var state = S.data[name];
                var converted = [];
                var recChain = Promise.resolve();
                state.records.forEach(function (record) {
                  recChain = recChain.then(function () {
                    if (record.deleted) { converted.push(record); return; }
                    var fields = Object.assign({}, record.fields);
                    var fieldChain = Promise.resolve();
                    table.fields.forEach(function (f) {
                      if (!f.private) return;
                      var v = fields[f.name];
                      if (v === undefined || v === "" || isSealed(v)) return;
                      fieldChain = fieldChain.then(function () {
                        if (isEncrypted(v)) {
                          return decryptValueAny(oldKeys, table, record.id, f.name, v).then(function (plain) {
                            return encryptValueV2(newKeys, table, record.id, f.name, plain);
                          }).then(function (enc) { fields[f.name] = enc; });
                        }
                        if (typeof v === "string") {
                          return encryptValueV2(newKeys, table, record.id, f.name, v).then(function (enc) { fields[f.name] = enc; });
                        }
                        throw new Error("PRIVATE field \\"" + f.name + "\\" of record " + record.id + " is damaged; password change aborted, nothing was written.");
                      });
                    });
                    return fieldChain.then(function () {
                      converted.push({ id: record.id, created: record.created, updated: nowIso(), rev: (record.rev || 0) + 1, fields: fields });
                    });
                  });
                });
                return recChain.then(function () {
                  return writeTable(table, converted, "Rotate data password in " + table.name).then(function (merged) {
                    state.records = merged.records;
                    writeCache(table, merged.records);
                  });
                });
              });
            });
            return tableChain.then(function () {
              S.keys[repo] = newKeys;
              return storeTokenBlob(newKeys, S.token).then(function () {
                return fetchSchema(repo).then(function (fresh) {
                  if (fresh.text === null) return null;
                  return makeVerifier(newKeys).then(function (verifier) {
                    var parsed = JSON.parse(fresh.text);
                    parsed.verifier = verifier;
                    return putFile(repo, "schema.json", JSON.stringify(parsed, null, 2) + "\\n", "Rotate Kelik Data password verifier", fresh.sha);
                  });
                });
              });
            });
          });
        });
      });
    });
  });
  return chain.then(function () {
    renderAll();
    return { changed: true };
  });
}

/* ---------------- rendering ---------------- */
function setStatus(panel, text, isError) {
  var status = panel.querySelector(".kd-status");
  if (!status) return;
  status.textContent = text;
  status.className = "kd-status" + (isError ? " kd-error" : "");
}
function inputType(field) {
  if (field.type === "EMAIL") return "email";
  if (field.type === "TEL") return "tel";
  if (field.type === "NUMBER") return "number";
  if (field.type === "DATE") return "date";
  if (field.type === "PASSWORD") return "password";
  return "text";
}
function fieldInput(field, value) {
  var wrap = el("div", "kd-field");
  var label = el("label", null, labelFor(field.name) + (field.required ? " *" : ""));
  var input;
  if (field.relation) {
    /* Relation picker (spec 3.8): options are the related
       table's records, labelled by their first text field. */
    input = el("select");
    input.setAttribute("data-kelik-relation", field.relation);
    var placeholder = el("option", null, "Choose\u2026");
    placeholder.value = "";
    input.appendChild(placeholder);
    var relTable = TABLES[field.relation];
    var relState = relTable ? S.data[field.relation] : null;
    if (relTable && relState && relState.records) {
      var labelField = relationLabelFieldOf(relTable);
      relState.records.filter(function (r) { return !r.deleted; }).forEach(function (relRecord) {
        var opt = el("option", null, String(relRecord.id).slice(0, 8));
        opt.value = relRecord.id;
        if (String(value) === String(relRecord.id)) opt.selected = true;
        input.appendChild(opt);
        if (labelField) {
          displayValue(relTable, labelField, relRecord).then(function (text) {
            if (text) opt.textContent = text;
          });
        }
      });
    }
  } else {
    input = el("input");
    input.type = inputType(field);
    if (value !== undefined && value !== null) input.value = value;
  }
  input.name = field.name;
  input.setAttribute("data-field", field.name);
  if (field.required) input.required = true;
  label.htmlFor = "";
  wrap.appendChild(label);
  wrap.appendChild(input);
  return wrap;
}
function relationLabelFieldOf(table) {
  var label = table.fields.filter(function (f) { return ["TEXT", "EMAIL", "TEL"].indexOf(f.type) >= 0; })[0];
  return label || null;
}
function relatedRecord(relName, id) {
  var relState = S.data[relName];
  if (!relState || !relState.records) return null;
  for (var i = 0; i < relState.records.length; i++) {
    if (String(relState.records[i].id) === String(id) && !relState.records[i].deleted) return relState.records[i];
  }
  return null;
}
/* View query (spec 3.8) on the GitHub backend: FILTER, SEARCH,
   SORT and PAGE apply client-side over the loaded records (the
   whole table is already in memory \u2014 that is the GitHub
   backend's honest scaling limit; Supabase runs them server-side). */
function panelQuery(panel) {
  var joins = [];
  var joinAttr = panel.getAttribute("data-kelik-join");
  if (joinAttr) {
    joinAttr.split(",").forEach(function (pair) {
      var dot = pair.indexOf(".");
      if (dot > 0) joins.push({ table: pair.slice(0, dot).trim(), field: pair.slice(dot + 1).trim() });
    });
  }
  var pageAttr = parseInt(panel.getAttribute("data-kelik-page") || "", 10);
  var searchAttr = panel.getAttribute("data-kelik-search") || "";
  var sortAttr = panel.getAttribute("data-kelik-sort") || "";
  var sort = null;
  if (sortAttr.trim()) {
    var parts = sortAttr.trim().split(/\\s+/);
    sort = { field: parts[0], dir: (parts[1] || "asc").toLowerCase() === "desc" ? "desc" : "asc" };
  }
  return {
    joins: joins,
    pageSize: pageAttr >= 1 && pageAttr <= 500 ? pageAttr : 0,
    searchFields: searchAttr.split(",").map(function (s) { return s.trim(); }).filter(Boolean),
    sort: sort,
    filter: panel.getAttribute("data-kelik-filter") || "",
  };
}
function applyPanelQuery(panel, table, records) {
  var q = panelQuery(panel);
  var rows = records.slice();
  if (q.filter) {
    var eq = q.filter.indexOf("=");
    if (eq > 0) {
      var fField = q.filter.slice(0, eq).trim();
      var fValue = q.filter.slice(eq + 1).trim();
      rows = rows.filter(function (r) {
        var actual = fField === "status" ? r.status : r.fields[fField];
        return String(actual === undefined || actual === null ? "" : actual) === fValue;
      });
    }
  }
  var searchText = (panel._search || "").trim().toLowerCase();
  if (searchText && q.searchFields.length) {
    rows = rows.filter(function (r) {
      return q.searchFields.some(function (fieldName) {
        var f = table.fields.filter(function (x) { return x.name === fieldName; })[0];
        if (!f || f.encrypted) return false;
        var value = r.fields[fieldName];
        return value !== undefined && value !== null && String(value).toLowerCase().indexOf(searchText) >= 0;
      });
    });
  }
  if (q.sort) {
    var sortField = q.sort.field;
    var dir = q.sort.dir === "desc" ? -1 : 1;
    rows.sort(function (a, b) {
      var av = sortField === "created" ? a.created : a.fields[sortField];
      var bv = sortField === "created" ? b.created : b.fields[sortField];
      if (av === bv) return 0;
      if (av === undefined || av === null) return 1;
      if (bv === undefined || bv === null) return -1;
      return (av < bv ? -1 : 1) * dir;
    });
  }
  panel._total = rows.length;
  if (q.pageSize) {
    var page = Math.min(panel._page || 0, Math.max(0, Math.ceil(rows.length / q.pageSize) - 1));
    panel._page = page;
    rows = rows.slice(page * q.pageSize, page * q.pageSize + q.pageSize);
  }
  panel._query = q;
  return rows;
}
function readFormValues(form) {
  var values = {};
  form.querySelectorAll("[data-field]").forEach(function (input) {
    values[input.getAttribute("data-field")] = input.value;
  });
  return values;
}
function renderTablePanel(panel) {
  var table = TABLES[panel.getAttribute("data-kelik-table")];
  if (!table) return;
  var state = S.data[table.name];
  var mount = panel.querySelector(".kd-mount");
  if (!mount) return;
  mount.textContent = "";
  if (state.offline) mount.appendChild(el("span", "kd-offline", "Offline \u2014 showing last synced records."));
  if (!state.loaded) { setStatus(panel, "Loading records\u2026"); return; }
  if (state.needsSignIn) { setStatus(panel, "Sign in to view these records."); return; }
  if (state.error) { setStatus(panel, state.error, true); return; }
  var editable = panel.getAttribute("data-kelik-editable") === "true";
  var readOnly = !!S.readOnly[table.repo];
  var canEdit = editable && S.signedIn && !readOnly;
  var q = panelQuery(panel);
  var visible = applyPanelQuery(panel, table, state.records.filter(function (r) { return !r.deleted; }));
  /* Search box lives outside the mount so re-renders keep focus. */
  var tools = panel.querySelector(".kd-tools");
  if (q.searchFields.length && !tools) {
    tools = el("div", "kd-tools");
    var searchWrap = el("div", "kd-field kd-search");
    var searchInput = el("input");
    searchInput.type = "search";
    searchInput.placeholder = "Search\u2026";
    searchInput.setAttribute("aria-label", "Search records");
    searchInput.value = panel._search || "";
    var debounce = null;
    searchInput.addEventListener("input", function () {
      if (debounce) clearTimeout(debounce);
      debounce = setTimeout(function () {
        panel._search = searchInput.value;
        panel._page = 0;
        renderTablePanel(panel);
      }, 300);
    });
    searchWrap.appendChild(searchInput);
    tools.appendChild(searchWrap);
    mount.parentNode.insertBefore(tools, mount);
  }
  var tableEl = el("table", "kd-table");
  var thead = el("thead");
  var headRow = el("tr");
  table.fields.forEach(function (f) { headRow.appendChild(el("th", null, labelFor(f.name))); });
  q.joins.forEach(function (pair) {
    headRow.appendChild(el("th", null, labelFor(String(pair.table).replace(/s$/, "")) + " " + String(pair.field).toLowerCase()));
  });
  if (canEdit) headRow.appendChild(el("th", null, ""));
  thead.appendChild(headRow);
  tableEl.appendChild(thead);
  var tbody = el("tbody");
  tableEl.appendChild(tbody);
  mount.appendChild(tableEl);
  if (q.pageSize) {
    var total = panel._total || 0;
    var pages = Math.max(1, Math.ceil(total / q.pageSize));
    var page = panel._page || 0;
    var pager = el("div", "kd-pager");
    var prev = el("button", "kd-btn kd-small", "Previous");
    prev.type = "button";
    prev.disabled = page <= 0;
    prev.addEventListener("click", function () { panel._page = Math.max(0, page - 1); renderTablePanel(panel); });
    pager.appendChild(prev);
    pager.appendChild(el("span", "kd-page-note", "Page " + (page + 1) + " of " + pages + " (" + total + " records)"));
    var next = el("button", "kd-btn kd-small", "Next");
    next.type = "button";
    next.disabled = page >= pages - 1;
    next.addEventListener("click", function () { panel._page = Math.min(pages - 1, page + 1); renderTablePanel(panel); });
    pager.appendChild(next);
    mount.appendChild(pager);
  }
  var statusText;
  var totalVisible = panel._total !== undefined ? panel._total : visible.length;
  if (totalVisible === 0) {
    statusText = "No records yet." + (editable && !S.signedIn ? " Sign in to add the first one." : "");
  } else {
    statusText = totalVisible + (totalVisible === 1 ? " record" : " records") + (state.offline ? " (offline copy)" : " \xB7 synced with GitHub");
  }
  if (state.queued > 0) statusText += " \xB7 " + state.queued + " change(s) queued to sync";
  if (state.dropped > 0) statusText += " \xB7 " + state.dropped + " damaged record(s) in the data file were ignored";
  if (S.conflicts[table.name]) statusText += " \xB7 " + S.conflicts[table.name];
  setStatus(panel, statusText);
  visible.forEach(function (record) {
    var row = el("tr");
    table.fields.forEach(function (f) {
      var cell = el("td");
      cell.textContent = "\u2026";
      row.appendChild(cell);
      if (f.relation) {
        /* Relation cells show the related record's label. */
        var relId = record.fields[f.name];
        var relTable = TABLES[f.relation];
        var relRecord = relId ? relatedRecord(f.relation, relId) : null;
        if (!relRecord || !relTable) {
          cell.textContent = relId ? String(relId).slice(0, 8) : "";
        } else {
          var labelField = relationLabelFieldOf(relTable);
          if (labelField) {
            displayValue(relTable, labelField, relRecord).then(function (text) {
              cell.textContent = text === null ? String(relId).slice(0, 8) : text;
            });
          } else {
            cell.textContent = String(relId).slice(0, 8);
          }
        }
        return;
      }
      displayValue(table, f, record).then(function (text) {
        if (text === null) {
          cell.textContent = "";
          cell.appendChild(el("span", "kd-locked", "Locked"));
          return;
        }
        // Spec 3.10 typed rendering: IMAGE cells show the image,
        // URL cells link. Only http(s) and relative paths are
        // honoured, whatever a hand-edited record contains.
        var safe = /^(https?:\\/\\/|\\/|\\.\\/|\\.\\.\\/)/i.test(text) || /^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(text);
        if (f.type === "IMAGE" && text !== "" && safe && /\\.(png|jpe?g|gif|webp|svg|avif)([?#]|$)/i.test(text)) {
          cell.textContent = "";
          var img = el("img", "kd-img");
          img.src = text;
          img.alt = labelFor(f.name);
          img.loading = "lazy";
          cell.appendChild(img);
        } else if (f.type === "URL" && text !== "" && safe) {
          cell.textContent = "";
          var link = el("a", null, text);
          link.href = text;
          cell.appendChild(link);
        } else {
          cell.textContent = text;
        }
      });
    });
    q.joins.forEach(function (pair) {
      var joinCell = el("td");
      joinCell.textContent = "\u2026";
      row.appendChild(joinCell);
      var relField = table.fields.filter(function (f) { return f.relation === pair.table; })[0];
      var relTable2 = TABLES[pair.table];
      var relRecord2 = relField ? relatedRecord(pair.table, record.fields[relField.name]) : null;
      var joinField = relTable2 ? relTable2.fields.filter(function (f) { return f.name === pair.field; })[0] : null;
      if (!relRecord2 || !relTable2 || !joinField) {
        joinCell.textContent = "\u2014";
      } else {
        displayValue(relTable2, joinField, relRecord2).then(function (text) {
          joinCell.textContent = text === null ? "Locked" : text === "" ? "\u2014" : text;
        });
      }
    });
    if (canEdit) {
      var actions = el("td", "kd-row-actions");
      var editBtn = el("button", "kd-btn kd-small", "Edit");
      editBtn.type = "button";
      editBtn.addEventListener("click", function () { openEditor(panel, table, record); });
      var delBtn = el("button", "kd-btn kd-small kd-danger", "Delete");
      delBtn.type = "button";
      delBtn.addEventListener("click", function () {
        if (!window.confirm("Delete this record? This commits the change to GitHub.")) return;
        deleteRecord(table, record.id).then(function () { renderAll(); }).catch(function (err) {
          setStatus(panel, "Delete failed: " + err.message, true);
        });
      });
      actions.appendChild(editBtn);
      actions.appendChild(document.createTextNode(" "));
      actions.appendChild(delBtn);
      row.appendChild(actions);
    }
    tbody.appendChild(row);
  });
  if (editable) {
    var actionsBar = el("div", "kd-actions");
    var addBtn = el("button", "kd-btn kd-primary", "Add record");
    addBtn.type = "button";
    addBtn.disabled = !canEdit;
    addBtn.addEventListener("click", function () { openEditor(panel, table, null); });
    actionsBar.appendChild(addBtn);
    if (!S.signedIn) actionsBar.appendChild(el("span", null, "Sign in to add or change records."));
    else if (readOnly) actionsBar.appendChild(el("span", null, "Read-only sign-in: your token cannot write to this repository."));
    mount.appendChild(actionsBar);
  }
}
function openEditor(panel, table, record) {
  var mount = panel.querySelector(".kd-mount");
  if (!mount) return;
  var existing = mount.querySelector(".kd-editor");
  if (existing) existing.remove();
  var form = el("form", "kd-editor");
  form.appendChild(el("h3", null, record ? "Edit record" : "Add record"));
  var values = {};
  var lockedFields = {};
  var chain = Promise.resolve();
  table.fields.forEach(function (f) {
    chain = chain.then(function () {
      if (!record) return;
      return displayValue(table, f, record).then(function (text) {
        if (text === null) {
          // Undecryptable PRIVATE value: never let a blank input
          // silently overwrite the ciphertext on save.
          lockedFields[f.name] = true;
          values[f.name] = "";
        } else {
          values[f.name] = text;
        }
      });
    });
  });
  chain.then(function () {
    table.fields.forEach(function (f) {
      var wrap = fieldInput(f, values[f.name] || "");
      if (lockedFields[f.name]) {
        var input = wrap.querySelector("input");
        input.setAttribute("data-locked", "true");
        input.placeholder = "Locked \u2014 leave blank to keep the stored value";
        wrap.appendChild(el("span", "kd-locked", "This value could not be opened with the current sign-in. Leaving it blank keeps the stored value unchanged."));
      }
      form.appendChild(wrap);
    });
    var bar = el("div", "kd-actions");
    var save = el("button", "kd-btn kd-primary", "Save");
    save.type = "submit";
    var cancel = el("button", "kd-btn", "Cancel");
    cancel.type = "button";
    cancel.addEventListener("click", function () { form.remove(); });
    bar.appendChild(save);
    bar.appendChild(cancel);
    form.appendChild(bar);
  });
  form.addEventListener("submit", function (event) {
    event.preventDefault();
    var vals = readFormValues(form);
    var errors = validate(table, vals);
    // A locked field left blank keeps its stored ciphertext, so it
    // must not trip the required check.
    errors = errors.filter(function (msg) {
      return !table.fields.some(function (f) { return lockedFields[f.name] && msg.indexOf(labelFor(f.name)) === 0; });
    });
    if (errors.length > 0) { setStatus(panel, errors.join(". ") + ".", true); return; }
    setStatus(panel, "Saving\u2026");
    buildRecord(table, vals, record).then(function (built) {
      table.fields.forEach(function (f) {
        if (lockedFields[f.name] && vals[f.name] === "" && record) {
          built.fields[f.name] = record.fields[f.name];
        }
      });
      var state = S.data[table.name];
      var next = record
        ? state.records.map(function (r) { return r.id === built.id ? built : r; })
        : state.records.concat([built]);
      return writeTable(table, next, (record ? "Update " : "Add ") + table.name + " record " + built.id).then(function (merged) {
        noteConflicts(table, merged);
        return merged;
      }).catch(function (err) {
        if (err.network) {
          enqueueRecords(table, [built]);
          setStatus(panel, "You are offline \u2014 this change is queued and will sync when you reconnect.");
          renderAll();
          return null;
        }
        throw err;
      });
    }).then(function (merged) {
      if (!merged) return;
      S.data[table.name].records = merged.records;
      writeCache(table, merged.records);
      renderAll();
    }).catch(function (err) {
      setStatus(panel, "Save failed: " + err.message, true);
    });
  });
  mount.appendChild(form);
  var first = form.querySelector("input");
  if (first) first.focus();
}
function noteConflicts(table, merged) {
  var conflicts = (merged && merged._conflicts) || [];
  if (conflicts.length > 0) {
    S.conflicts[table.name] = conflicts.length + " conflicting edit(s) were resolved by revision order \u2014 check the affected record(s).";
  }
}
function deleteRecord(table, id) {
  var state = S.data[table.name];
  var existing = null;
  state.records.forEach(function (r) { if (r.id === id) existing = r; });
  if (!existing) return Promise.reject(new Error("Record not found."));
  var tombstone = {
    id: existing.id,
    created: existing.created,
    updated: nowIso(),
    rev: (existing.rev || 0) + 1,
    deleted: true,
    fields: {}
  };
  var next = state.records.map(function (r) { return r.id === id ? tombstone : r; });
  return writeTable(table, next, "Delete " + table.name + " record " + id).then(function (merged) {
    noteConflicts(table, merged);
    state.records = merged.records;
    writeCache(table, merged.records);
    return merged;
  }).catch(function (err) {
    if (err.network) {
      enqueueRecords(table, [tombstone]);
      renderAll();
      return { records: state.records, queued: true };
    }
    throw err;
  });
}
function renderFormPanel(panel) {
  var table = TABLES[panel.getAttribute("data-kelik-table")];
  if (!table) return;
  var form = panel.querySelector("form.kd-form");
  if (!form || form.getAttribute("data-kelik-wired") === "true") return;
  form.setAttribute("data-kelik-wired", "true");
  /* Populate relation pickers from the related table's records. */
  table.fields.forEach(function (f) {
    if (!f.relation) return;
    var select = form.querySelector('[data-field="' + f.name + '"]');
    if (!select) return;
    var relTable = TABLES[f.relation];
    var relState = S.data[f.relation];
    if (!relTable || !relState || !relState.records) return;
    var labelField = relationLabelFieldOf(relTable);
    relState.records.filter(function (r) { return !r.deleted; }).forEach(function (relRecord) {
      var opt = el("option", null, String(relRecord.id).slice(0, 8));
      opt.value = relRecord.id;
      select.appendChild(opt);
      if (labelField) {
        displayValue(relTable, labelField, relRecord).then(function (text) {
          if (text) opt.textContent = text;
        });
      }
    });
  });
  form.addEventListener("submit", function (event) {
    event.preventDefault();
    var values = readFormValues(form);
    submitValues(panel, table, values).then(function () { form.reset(); }).catch(function () {});
  });
}
function submitValues(panel, table, values) {
  var errors = validate(table, values);
  if (errors.length > 0) {
    setStatus(panel, errors.join(". ") + ".", true);
    return Promise.reject(new Error(errors.join(". ")));
  }
  var mode = panel.getAttribute("data-kelik-submit") || table.submit || "direct";
  setStatus(panel, "Sending\u2026");
  if (mode === "pr") {
    // PRIVATE values are sealed to the owner's seal key before
    // anything leaves the browser; buildSealedRecord refuses
    // (honest error, nothing sent) when sealing is impossible.
    // Signed-out visitors first learn whether sign-in is needed
    // at all, so a private repository says "sign in" rather than
    // reporting a missing seal key it cannot read anonymously.
    var ready = S.token
      ? Promise.resolve()
      : getRepo(table.repo).then(function (info) {
          if (info.private) {
            setStatus(panel, "This form needs GitHub sign-in to submit. Sign in above, then send again.", true);
            throw new Error("sign-in required");
          }
        }).catch(function (err) {
          if (err.message === "sign-in required") throw err;
          if (err.status === 404) {
            setStatus(panel, "This form needs GitHub sign-in to submit. Sign in above, then send again.", true);
            throw new Error("sign-in required");
          }
          throw err;
        });
    return ready.then(function () {
      return buildSealedRecord(table, values);
    }).then(function (record) {
    if (S.token) {
      return createSubmissionPr(table, record).then(function (pr) {
        setStatus(panel, "Submitted for review. The owner can merge Pull Request #" + pr.number + " to accept it.");
        var status = panel.querySelector(".kd-status");
        if (status && pr.htmlUrl && /^https:\\/\\/github\\.com\\//.test(pr.htmlUrl)) {
          status.appendChild(document.createTextNode(" "));
          var link = el("a", null, "View Pull Request");
          link.href = pr.htmlUrl;
          link.target = "_blank";
          link.rel = "noopener";
          status.appendChild(link);
        }
        return pr;
      }).catch(function (err) {
        setStatus(panel, "Submission failed: " + err.message, true);
        throw err;
      });
    }
    // Signed out on a public repository (checked above): a
    // prefilled GitHub issue carries the sealed record.
    return Promise.resolve().then(function () {
      var lines = table.fields.map(function (f) {
        var v = record.fields[f.name];
        // Sealed PRIVATE values are never spelled out in the
        // issue text; the JSON below carries only ciphertext.
        return labelFor(f.name) + ": " + (isSealed(v) ? "(sealed)" : (v || ""));
      });
      var body = lines.join("\\n") + "\\n\\n---\\nKelik record:\\n\\n\`\`\`json\\n" + JSON.stringify(record, null, 2) + "\\n\`\`\`";
      var url = "https://github.com/" + table.repo + "/issues/new?title=" + encodeURIComponent("New " + table.name + " submission") + "&body=" + encodeURIComponent(body);
      setStatus(panel, "One more step: send this enquiry on GitHub so the owner can review it.");
      var status = panel.querySelector(".kd-status");
      if (status) {
        status.appendChild(document.createTextNode(" "));
        var link = el("a", null, "Continue on GitHub");
        link.href = url;
        link.target = "_blank";
        link.rel = "noopener";
        status.appendChild(link);
      }
      return { issueUrl: url };
    }).catch(function (err) {
      if (err.message !== "sign-in required") setStatus(panel, "Submission failed: " + err.message, true);
      throw err;
    });
    }).catch(function (err) {
      setStatus(panel, err.message, true);
      throw err;
    });
  }
  // direct mode
  if (!S.signedIn) {
    setStatus(panel, "Sign in first \u2014 direct submissions need your GitHub sign-in.", true);
    return Promise.reject(new Error("sign-in required"));
  }
  return buildRecord(table, values, null).then(function (built) {
    var state = S.data[table.name];
    return writeTable(table, state.records.concat([built]), "Add " + table.name + " record " + built.id).then(function (merged) {
      noteConflicts(table, merged);
      return merged;
    }).catch(function (err) {
      if (err.network) {
        enqueueRecords(table, [built]);
        setStatus(panel, "You are offline \u2014 your entry is queued and will sync when you reconnect.");
        renderAll();
        return null;
      }
      throw err;
    });
  }).then(function (merged) {
    if (!merged) return { queued: true };
    S.data[table.name].records = merged.records;
    writeCache(table, merged.records);
    setStatus(panel, "Saved. Thank you!");
    renderAll();
    return merged;
  }).catch(function (err) {
    setStatus(panel, "Save failed: " + err.message, true);
    throw err;
  });
}
function renderStatsPanel(panel) {
  var table = TABLES[panel.getAttribute("data-kelik-table")];
  if (!table) return;
  var state = S.data[table.name];
  if (!state.loaded) { setStatus(panel, "Loading totals\u2026"); return; }
  if (state.needsSignIn) { setStatus(panel, "Sign in to view these totals."); return; }
  if (state.error) { setStatus(panel, state.error, true); return; }
  var records = state.records.filter(function (r) { return !r.deleted; });
  var jobs = [];
  panel.querySelectorAll("[data-kelik-stat-value]").forEach(function (node) {
    var key = node.getAttribute("data-kelik-stat-value");
    if (key === "count") {
      node.textContent = String(records.length);
    } else if (key === "recent") {
      var latest = "";
      records.forEach(function (r) { if (r.created && r.created > latest) latest = r.created; });
      node.textContent = latest ? latest.slice(0, 10) : "\u2014";
    } else if (key.indexOf("sum:") === 0) {
      var fieldName = key.slice(4);
      var field = null;
      table.fields.forEach(function (f) { if (f.name === fieldName) field = f; });
      if (!field) { node.textContent = "\u2014"; return; }
      node.textContent = "\u2026";
      jobs.push(Promise.all(records.map(function (r) { return displayValue(table, field, r); })).then(function (texts) {
        if (texts.some(function (t) { return t === null; })) {
          node.textContent = "";
          node.appendChild(el("span", "kd-locked", "Locked"));
          return;
        }
        var total = 0;
        texts.forEach(function (t) { var n = Number(t); if (Number.isFinite(n)) total += n; });
        node.textContent = field.type === "MONEY" ? total.toFixed(2) : String(total);
      }));
    }
  });
  Promise.all(jobs).then(function () {
    setStatus(panel, records.length + (records.length === 1 ? " record" : " records") + (state.offline ? " (offline copy)" : ""));
  });
}
function renderAll() {
  S.panels.forEach(function (panel) {
    var view = panel.getAttribute("data-kelik-view");
    if (view === "table") renderTablePanel(panel);
    else if (view === "stats") renderStatsPanel(panel);
    else renderFormPanel(panel);
  });
}

/* ---------------- sign-in bar ---------------- */
var signInBar = null;
function buildSignInBar() {
  if (!CFG.account || S.panels.length === 0) return;
  if (CFG.login && CFG.login !== "github") return;
  var first = S.panels[0];
  if (!first.parentNode) return;
  signInBar = el("section", "kd-signin");
  signInBar.setAttribute("aria-label", "GitHub sign-in");
  var tokenField = el("div", "kd-field");
  var tokenLabel = el("label", null, "GitHub token");
  var tokenInput = el("input");
  tokenInput.type = "password";
  tokenInput.autocomplete = "off";
  tokenInput.placeholder = "github_pat_\u2026";
  tokenField.appendChild(tokenLabel);
  tokenField.appendChild(tokenInput);
  var passField = el("div", "kd-field");
  var passLabel = el("label", null, "Password");
  var passInput = el("input");
  passInput.type = "password";
  passInput.autocomplete = "current-password";
  passField.appendChild(passLabel);
  passField.appendChild(passInput);
  var sealField = el("div", "kd-field");
  var sealLabel = el("label", null, "Seal key (owner, optional)");
  var sealInput = el("input");
  sealInput.type = "password";
  sealInput.autocomplete = "off";
  sealInput.placeholder = "base64 seal private key";
  sealField.appendChild(sealLabel);
  sealField.appendChild(sealInput);
  var signInBtn = el("button", "kd-btn kd-primary", "Sign in");
  signInBtn.type = "button";
  var signOutBtn = el("button", "kd-btn", "Sign out");
  signOutBtn.type = "button";
  signOutBtn.style.display = "none";
  var forgetBtn = el("button", "kd-btn", "Forget saved sign-in");
  forgetBtn.type = "button";
  var barStatus = el("span", "kd-status", "");
  var note = el("p", "kd-signin-note", "Your token stays in this browser, encrypted with your password, and is sent only to GitHub. Use a fine-grained token limited to this one repository (Contents and Pull requests). PRIVATE fields are encrypted with the same password before anything is stored. The seal key (owner only) opens sealed submissions and is kept in memory only \u2014 never stored. Sign-in locks itself after 15 minutes idle.");
  signInBar.appendChild(tokenField);
  signInBar.appendChild(passField);
  signInBar.appendChild(sealField);
  signInBar.appendChild(signInBtn);
  signInBar.appendChild(signOutBtn);
  signInBar.appendChild(forgetBtn);
  signInBar.appendChild(barStatus);
  signInBar.appendChild(note);
  // On canvas pages the panels are positioned overlays, so the
  // sign-in bar lives at the top of the first panel; on html pages
  // it sits in flow above the first panel.
  if (first.classList && first.classList.contains("kelik-data-panel")) {
    first.insertBefore(signInBar, first.firstChild);
  } else {
    first.parentNode.insertBefore(signInBar, first);
  }
  signInBar._tokenInput = tokenInput;
  signInBar._passInput = passInput;
  signInBar._sealInput = sealInput;
  signInBar._signInBtn = signInBtn;
  signInBar._signOutBtn = signOutBtn;
  signInBar._status = barStatus;
  signInBtn.addEventListener("click", function () {
    barStatus.textContent = "Signing in\u2026";
    unlock(passInput.value, tokenInput.value.trim() || null, sealInput.value.trim() || null).then(function (result) {
      tokenInput.value = "";
      passInput.value = "";
      sealInput.value = "";
      if (!result.unsealFailed && result.sealedPending === 0 && !result.weakPassword) barStatus.textContent = "Signed in.";
    }).catch(function (err) {
      barStatus.textContent = err.message;
    });
  });
  signOutBtn.addEventListener("click", function () {
    lock();
    barStatus.textContent = "Signed out.";
  });
  forgetBtn.addEventListener("click", function () {
    forgetSavedSignIn();
    tokenInput.value = "";
    passInput.value = "";
    sealInput.value = "";
    barStatus.textContent = "Saved sign-in removed from this device. Revoke the token on GitHub too if the device is shared.";
  });
}
function updateSignInBar() {
  if (!signInBar) return;
  signInBar._signOutBtn.style.display = S.signedIn ? "" : "none";
  signInBar._signInBtn.style.display = S.signedIn ? "none" : "";
  signInBar._tokenInput.disabled = S.signedIn;
  signInBar._passInput.disabled = S.signedIn;
  if (signInBar._sealInput) signInBar._sealInput.disabled = S.signedIn;
  if (S.signedIn) signInBar._status.textContent = "Signed in.";
}

/* ---------------- public API + boot ---------------- */
function addRecord(tableName, values) {
  var table = TABLES[tableName];
  if (!table) return Promise.reject(new Error("Unknown table " + tableName));
  if (!S.signedIn) return Promise.reject(new Error("Sign in first."));
  return buildRecord(table, values, null).then(function (built) {
    var state = S.data[table.name];
    return writeTable(table, state.records.concat([built]), "Add " + table.name + " record " + built.id).then(function (merged) {
      noteConflicts(table, merged);
      return merged;
    }).catch(function (err) {
      if (err.network) {
        enqueueRecords(table, [built]);
        renderAll();
        return { records: S.data[table.name].records, queued: true };
      }
      throw err;
    });
  }).then(function (merged) {
    S.data[table.name].records = merged.records;
    writeCache(table, merged.records);
    renderAll();
    return merged.records.filter(function (r) { return !r.deleted; });
  });
}
function submitForm(tableName, values) {
  var table = TABLES[tableName];
  if (!table) return Promise.reject(new Error("Unknown table " + tableName));
  var panel = null;
  S.panels.forEach(function (p) {
    if (p.getAttribute("data-kelik-table") === tableName && p.getAttribute("data-kelik-view") === "form") panel = p;
  });
  if (!panel) return Promise.reject(new Error("No DATAFORM panel for " + tableName));
  return submitValues(panel, table, values);
}
function getRecords(tableName) {
  var table = TABLES[tableName];
  if (!table) return Promise.reject(new Error("Unknown table " + tableName));
  var state = S.data[tableName];
  var out = [];
  var chain = Promise.resolve();
  state.records.filter(function (r) { return !r.deleted; }).forEach(function (record) {
    chain = chain.then(function () {
      var view = { id: record.id, created: record.created, updated: record.updated, fields: {} };
      var inner = Promise.resolve();
      table.fields.forEach(function (f) {
        inner = inner.then(function () {
          return displayValue(table, f, record).then(function (text) { view.fields[f.name] = text; });
        });
      });
      return inner.then(function () { out.push(view); });
    });
  });
  return chain.then(function () { return out; });
}
S.panels = Array.prototype.slice.call(document.querySelectorAll("[data-kelik-table]")).filter(function (p) {
  return !!TABLES[p.getAttribute("data-kelik-table")];
});
buildSignInBar();
renderAll();
["pointerdown", "keydown"].forEach(function (eventName) {
  if (document.addEventListener) document.addEventListener(eventName, function () { if (S.signedIn) armAutoLock(); }, { passive: true });
});
if (window.addEventListener) window.addEventListener("online", function () {
  loadAll().then(function () { renderAll(); });
});
var ready = loadAll().then(function () { renderAll(); return true; });
window.KelikData = {
  ready: ready,
  unlock: unlock,
  lock: lock,
  changePassword: changePassword,
  forgetSavedSignIn: forgetSavedSignIn,
  addRecord: addRecord,
  submitForm: submitForm,
  getRecords: getRecords,
  refresh: function () { return loadAll().then(function () { renderAll(); }); },
  state: function () {
    return { signedIn: S.signedIn, tables: Object.keys(S.data).map(function (name) {
      return { name: name, records: S.data[name].records.filter(function (r) { return !r.deleted; }).length, offline: S.data[name].offline, needsSignIn: S.data[name].needsSignIn, sealedPending: countSealedPending(TABLES[name], S.data[name].records), queued: S.data[name].queued || 0, dropped: S.data[name].dropped || 0, readOnly: !!S.readOnly[TABLES[name].repo] };
    }) };
  }
};
})();`;function si(){return sc}var sc=`(function () {
"use strict";
var cfgEl = document.getElementById("kelik-data-config");
if (!cfgEl) return;
var CFG;
try { CFG = JSON.parse(cfgEl.textContent || "{}"); } catch (e) { return; }
var TABLES = {};
(CFG.tables || []).forEach(function (t) {
  if (t && t.backend === "supabase" && typeof t.name === "string" && t.supabase && typeof t.supabase.url === "string" && Array.isArray(t.fields)) {
    TABLES[t.name] = t;
  }
});
var ACTIONS = {};
(CFG.actions || []).forEach(function (a) { if (a && a.name) ACTIONS[a.name] = a; });
var PAYMENTS = CFG.payments || [];
var hasPay = document.querySelector("[data-kelik-pay]") !== null;
if (Object.keys(TABLES).length === 0 && !hasPay) return;

/* Loopback-only API override for tests/mocks. */
var API_OVERRIDE = null;
(function () {
  var override = typeof window !== "undefined" && window.KELIK_SUPABASE_API;
  if (typeof override !== "string" || override === "") return;
  try {
    var u = new URL(override);
    var loopback = u.hostname === "localhost" || u.hostname === "127.0.0.1" || u.hostname === "::1" || u.hostname === "[::1]";
    if (loopback) API_OVERRIDE = override.replace(/\\/+$/, "");
  } catch (e) {}
})();
var POLL_MS = 5000;
(function () {
  var v = typeof window !== "undefined" && window.KELIK_SB_POLL_MS;
  if (typeof v === "number" && v >= 250 && v <= 60000) POLL_MS = v;
})();

function baseOf(table) { return API_OVERRIDE || String(table.supabase.url || "").replace(/\\/+$/, ""); }
function pgName(name) { return String(name).replace(/-/g, "_"); }
function el(tag, cls, text) {
  var node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined && text !== null) node.textContent = text;
  return node;
}
function labelFor(name) {
  var spaced = String(name).replace(/[_-]+/g, " ").trim();
  return spaced === "" ? name : spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/* ---------------- session + auth ---------------- */
var SESSION_KEY = "kelik-sb-session";
var session = null;
var role = null;
var encKey = null; /* AES-GCM key from the sign-in password (memory only) */
var encKeyUser = null; /* per-user key for PERUSER fields (spec 3.8) */
try {
  var raw = localStorage.getItem(SESSION_KEY);
  if (raw) session = JSON.parse(raw);
} catch (e) {}
function saveSession() {
  try {
    if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else localStorage.removeItem(SESSION_KEY);
  } catch (e) {}
}
function authHeaders(table) {
  var token = session && session.access_token ? session.access_token : table.supabase.anonKey;
  return {
    apikey: table.supabase.anonKey,
    Authorization: "Bearer " + token,
    "Content-Type": "application/json",
  };
}
function anyTable() {
  var names = Object.keys(TABLES);
  return names.length ? TABLES[names[0]] : null;
}
function deriveKey(password, url, userId) {
  /* Format v2 (matches the GitHub backend): PBKDF2 600000 ->
     HKDF-separated field key, AES-GCM with AAD binding. PERUSER
     fields (spec 3.8) derive with the user id in the salt, so
     each user's key differs even for the same password \u2014 one
     user's ciphertext cannot be opened with another's key. */
  var saltText = userId ? "kelik-data:" + url + ":user:" + userId : "kelik-data:" + url;
  var enc = new TextEncoder();
  return crypto.subtle
    .importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"])
    .then(function (material) {
      return crypto.subtle.deriveBits(
        { name: "PBKDF2", salt: enc.encode(saltText), iterations: 600000, hash: "SHA-256" },
        material,
        256,
      );
    })
    .then(function (bits) {
      return crypto.subtle.importKey("raw", bits, "HKDF", false, ["deriveKey"]);
    })
    .then(function (hkdfKey) {
      return crypto.subtle.deriveKey(
        { name: "HKDF", hash: "SHA-256", salt: enc.encode(saltText), info: enc.encode(userId ? "kelik-field-v2-peruser" : "kelik-field-v2") },
        hkdfKey,
        { name: "AES-GCM", length: 256 },
        false,
        ["encrypt", "decrypt"],
      );
    });
}
function b64(bytes) {
  var s = "";
  bytes.forEach(function (b) { s += String.fromCharCode(b); });
  return btoa(s);
}
function unb64(text) {
  var s = atob(text);
  var out = new Uint8Array(s.length);
  for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
function encryptValue(plain, aad, perUser) {
  var key = perUser ? encKeyUser : encKey;
  if (!key) return Promise.reject(new Error("locked"));
  var iv = crypto.getRandomValues(new Uint8Array(12));
  return crypto.subtle
    .encrypt({ name: "AES-GCM", iv: iv, additionalData: new TextEncoder().encode(aad) }, key, new TextEncoder().encode(String(plain)))
    .then(function (ct) { return JSON.stringify({ k: "aes-gcm", iv: b64(iv), ct: b64(new Uint8Array(ct)) }); });
}
function decryptValue(stored, aad, perUser) {
  var key = perUser ? encKeyUser : encKey;
  if (!key) return Promise.resolve(null);
  var parsed;
  try { parsed = JSON.parse(stored); } catch (e) { return Promise.resolve(null); }
  if (!parsed || parsed.k !== "aes-gcm") return Promise.resolve(null);
  return crypto.subtle
    .decrypt({ name: "AES-GCM", iv: unb64(parsed.iv), additionalData: new TextEncoder().encode(aad) }, key, unb64(parsed.ct))
    .then(function (pt) { return new TextDecoder().decode(pt); })
    .catch(function () { return null; });
}

/* Sealed submissions (spec 3.7): public submitters cannot encrypt
   to the owner's password, so ENCRYPTED fields on queue tables
   seal to the owner's X25519 public key (SEALKEY in the DATA
   block). The owner imports the private half once
   (KelikSupabase.importSealKey); it stays in this browser's
   localStorage and never leaves the device. Same construction as
   the GitHub backend's sealed PR fields. */
var sealPrivate = null;
try { sealPrivate = localStorage.getItem("kelik-sb-sealkey"); } catch (e) {}
function importSealPublicSb(b64text) {
  return crypto.subtle.importKey("raw", unb64(b64text.trim()), { name: "X25519" }, false, []);
}
function importSealPrivateSb(b64text) {
  var prefix = [0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x6e, 0x04, 0x22, 0x04, 0x20];
  var raw = unb64(b64text.trim());
  var der = new Uint8Array(prefix.length + raw.length);
  der.set(prefix, 0);
  der.set(raw, prefix.length);
  return crypto.subtle.importKey("pkcs8", der, { name: "X25519" }, false, ["deriveBits"]);
}
function sealAesKeySb(shared, table) {
  return crypto.subtle.importKey("raw", shared, "HKDF", false, ["deriveKey"]).then(function (material) {
    return crypto.subtle.deriveKey(
      { name: "HKDF", hash: "SHA-256", salt: new TextEncoder().encode("kelik-seal:" + baseOf(table)), info: new TextEncoder().encode("kelik-sealed-field-v2") },
      material,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
  });
}
function sealValueSb(table, aad, plain) {
  return importSealPublicSb(table.sealKey).then(function (ownerPublic) {
    return crypto.subtle.generateKey({ name: "X25519" }, true, ["deriveBits"]).then(function (ephemeral) {
      return crypto.subtle.deriveBits({ name: "X25519", public: ownerPublic }, ephemeral.privateKey, 256).then(function (shared) {
        return sealAesKeySb(shared, table).then(function (key) {
          var iv = crypto.getRandomValues(new Uint8Array(12));
          return crypto.subtle
            .encrypt({ name: "AES-GCM", iv: iv, additionalData: new TextEncoder().encode(aad) }, key, new TextEncoder().encode(String(plain)))
            .then(function (ct) {
              return crypto.subtle.exportKey("raw", ephemeral.publicKey).then(function (epk) {
                return JSON.stringify({ k: "sealed", v: 2, epk: b64(new Uint8Array(epk)), iv: b64(iv), ct: b64(new Uint8Array(ct)) });
              });
            });
        });
      });
    });
  });
}
function unsealValueSb(table, aad, parsed) {
  if (!sealPrivate) return Promise.resolve(null);
  return importSealPrivateSb(sealPrivate)
    .then(function (privateKey) {
      return importSealPublicSb(parsed.epk).then(function (ephemeralPublic) {
        return crypto.subtle.deriveBits({ name: "X25519", public: ephemeralPublic }, privateKey, 256);
      });
    })
    .then(function (shared) { return sealAesKeySb(shared, table); })
    .then(function (key) {
      return crypto.subtle.decrypt(
        { name: "AES-GCM", iv: unb64(parsed.iv), additionalData: new TextEncoder().encode(aad) },
        key,
        unb64(parsed.ct),
      );
    })
    .then(function (pt) { return new TextDecoder().decode(pt); })
    .catch(function () { return null; });
}
function importSealKey(b64text) {
  var raw;
  try { raw = unb64(String(b64text).trim()); } catch (e) { return Promise.reject(new Error("seal key must be base64")); }
  if (raw.length !== 32) return Promise.reject(new Error("seal key must be base64 encoding 32 bytes"));
  sealPrivate = String(b64text).trim();
  try { localStorage.setItem("kelik-sb-sealkey", sealPrivate); } catch (e) {}
  return refreshAll().then(function () { return state(); });
}

function fetchRole() {
  var table = anyTable();
  if (!table || !session || !session.user || !session.user.id) { role = null; return Promise.resolve(null); }
  return fetch(baseOf(table) + "/rest/v1/profiles?id=eq." + encodeURIComponent(session.user.id) + "&select=role", {
    headers: authHeaders(table),
  })
    .then(function (r) { return r.ok ? r.json() : []; })
    .then(function (rows) {
      role = rows && rows[0] && rows[0].role ? rows[0].role : null;
      return role;
    })
    .catch(function () { role = null; return null; });
}

function signIn(email, password) {
  var table = anyTable();
  if (!table) return Promise.reject(new Error("no Supabase table on this page"));
  return fetch(baseOf(table) + "/auth/v1/token?grant_type=password", {
    method: "POST",
    headers: { apikey: table.supabase.anonKey, "Content-Type": "application/json" },
    body: JSON.stringify({ email: email, password: password }),
  })
    .then(function (r) {
      return r.json().then(function (body) {
        if (!r.ok) throw new Error((body && (body.error_description || body.msg || body.message)) || "Sign-in failed");
        return body;
      });
    })
    .then(function (body) {
      session = { access_token: body.access_token, refresh_token: body.refresh_token, user: body.user };
      saveSession();
      return deriveKey(password, baseOf(table)).then(function (key) {
        encKey = key;
        var userId = body.user && body.user.id ? body.user.id : null;
        if (!userId) return fetchRole();
        return deriveKey(password, baseOf(table), userId).then(function (userKey) {
          encKeyUser = userKey;
          return fetchRole();
        });
      });
    })
    .then(function () { return refreshAll(); })
    .then(function () { renderAll(); return state(); });
}
function magicLink(email) {
  var table = anyTable();
  if (!table) return Promise.reject(new Error("no Supabase table on this page"));
  return fetch(baseOf(table) + "/auth/v1/otp", {
    method: "POST",
    headers: { apikey: table.supabase.anonKey, "Content-Type": "application/json" },
    body: JSON.stringify({ email: email, create_user: false }),
  }).then(function (r) {
    if (!r.ok) throw new Error("Could not send the sign-in link");
    return true;
  });
}
function signOut() {
  var table = anyTable();
  var done = function () {
    session = null; role = null; encKey = null; encKeyUser = null; saveSession();
    return refreshAll().then(function () { renderAll(); });
  };
  if (!table || !session) { done(); return Promise.resolve(); }
  return fetch(baseOf(table) + "/auth/v1/logout", { method: "POST", headers: authHeaders(table) })
    .then(done, done);
}
function state() {
  return {
    signedIn: !!(session && session.access_token),
    role: role,
    email: session && session.user ? session.user.email : null,
  };
}

/* ---------------- REST ---------------- */
var RECORDS = {};
var OFFLINE = {};
function cacheKey(name) { return "kelik-sb-cache:" + name; }
function loadCache(name) {
  try {
    var raw = localStorage.getItem(cacheKey(name));
    return raw ? JSON.parse(raw) : null;
  } catch (e) { return null; }
}
function saveCache(name, rows) {
  try { localStorage.setItem(cacheKey(name), JSON.stringify(rows)); } catch (e) {}
}
function rest(table, path, options) {
  options = options || {};
  var headers = authHeaders(table);
  if (options.prefer) headers.Prefer = options.prefer;
  return fetch(baseOf(table) + "/rest/v1/" + path, {
    method: options.method || "GET",
    headers: headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  }).then(function (r) {
    return r.text().then(function (text) {
      var body = null;
      try { body = text ? JSON.parse(text) : null; } catch (e) {}
      if (!r.ok) {
        var msg = (body && (body.message || body.hint || body.details)) || ("Request failed (" + r.status + ")");
        throw new Error(msg);
      }
      return body;
    });
  });
}
function listRecords(name) {
  var table = TABLES[name];
  if (!table) return Promise.reject(new Error("unknown table " + name));
  return rest(table, pgName(name) + "?select=*&order=created_at.asc")
    .then(function (rows) {
      rows = Array.isArray(rows) ? rows : [];
      return decryptRows(table, rows).then(function (decrypted) {
        RECORDS[name] = decrypted;
        OFFLINE[name] = false;
        saveCache(name, rows);
        return decrypted;
      });
    })
    .catch(function (err) {
      var cached = loadCache(name);
      if (cached) {
        OFFLINE[name] = true;
        return decryptRows(table, cached).then(function (decrypted) {
          RECORDS[name] = decrypted;
          return decrypted;
        });
      }
      throw err;
    });
}

/* ---------------- view queries (spec 3.8) ----------------
   DATATABLE JOIN / PAGE / SEARCH / SORT / FILTER compile to one
   PostgREST request per panel: embedded relations in select=,
   eq/ilike filters, order=, and limit/offset with an exact
   count \u2014 the browser never downloads a whole table to render
   one screen. */
function panelQuery(panel) {
  var joins = [];
  var joinAttr = panel.getAttribute("data-kelik-join");
  if (joinAttr) {
    joinAttr.split(",").forEach(function (pair) {
      var dot = pair.indexOf(".");
      if (dot > 0) joins.push({ table: pair.slice(0, dot).trim(), field: pair.slice(dot + 1).trim() });
    });
  }
  var pageAttr = parseInt(panel.getAttribute("data-kelik-page") || "", 10);
  var searchAttr = panel.getAttribute("data-kelik-search") || "";
  var sortAttr = panel.getAttribute("data-kelik-sort") || "";
  var sort = null;
  if (sortAttr.trim()) {
    var parts = sortAttr.trim().split(/\\s+/);
    sort = { field: parts[0], dir: (parts[1] || "asc").toLowerCase() === "desc" ? "desc" : "asc" };
  }
  return {
    joins: joins,
    pageSize: pageAttr >= 1 && pageAttr <= 500 ? pageAttr : 0,
    searchFields: searchAttr.split(",").map(function (s) { return s.trim(); }).filter(Boolean),
    sort: sort,
    filter: panel.getAttribute("data-kelik-filter") || "",
  };
}
function joinHeader(pair) {
  var tableLabel = labelFor(String(pair.table).replace(/s$/, ""));
  return tableLabel + " " + String(pair.field).toLowerCase();
}
function textLike(field) {
  return ["TEXT", "EMAIL", "TEL", "CHOICE", "URL", "PASSWORD"].indexOf(field.type) >= 0;
}
function queryPanel(panel) {
  var name = panel.getAttribute("data-kelik-table");
  var table = TABLES[name];
  if (!table) return Promise.resolve([]);
  var q = panelQuery(panel);
  var byTable = {};
  q.joins.forEach(function (j) {
    if (!byTable[j.table]) byTable[j.table] = [];
    byTable[j.table].push(pgName(j.field));
  });
  var select = "*";
  Object.keys(byTable).forEach(function (t) {
    select += "," + pgName(t) + "(" + byTable[t].join(",") + ")";
  });
  var params = ["select=" + encodeURIComponent(select)];
  if (q.filter) {
    var eq = q.filter.indexOf("=");
    if (eq > 0) {
      var fField = q.filter.slice(0, eq).trim();
      var fValue = q.filter.slice(eq + 1).trim();
      params.push((fField === "status" ? "status" : pgName(fField)) + "=eq." + encodeURIComponent(fValue));
    }
  }
  var searchText = (panel._search || "").trim().replace(/[,()*]/g, " ");
  if (searchText && q.searchFields.length) {
    var clauses = [];
    q.searchFields.forEach(function (fieldName) {
      var f = table.fields.filter(function (x) { return x.name === fieldName; })[0];
      if (f && textLike(f)) clauses.push(pgName(fieldName) + ".ilike.*" + encodeURIComponent(searchText) + "*");
    });
    if (clauses.length) params.push("or=(" + clauses.join(",") + ")");
  }
  params.push("order=" + (q.sort ? (q.sort.field === "created" ? "created_at" : pgName(q.sort.field)) + "." + q.sort.dir : "created_at.asc"));
  var page = panel._page || 0;
  if (q.pageSize) {
    params.push("limit=" + q.pageSize);
    params.push("offset=" + page * q.pageSize);
  }
  var headers = authHeaders(table);
  if (q.pageSize) headers.Prefer = "count=exact";
  return fetch(baseOf(table) + "/rest/v1/" + pgName(name) + "?" + params.join("&"), { headers: headers })
    .then(function (r) {
      return r.text().then(function (text) {
        var body = null;
        try { body = text ? JSON.parse(text) : null; } catch (e) {}
        if (!r.ok) {
          var msg = (body && (body.message || body.hint || body.details)) || ("Request failed (" + r.status + ")");
          throw new Error(msg);
        }
        var range = r.headers.get("content-range") || "";
        var total = /\\/(\\d+)$/.exec(range);
        panel._total = total ? Number(total[1]) : (Array.isArray(body) ? body.length : 0);
        return Array.isArray(body) ? body : [];
      });
    })
    .then(function (rows) {
      return decryptRows(table, rows).then(function (decrypted) {
        panel._rows = decrypted;
        panel._query = q;
        OFFLINE[name] = false;
        return decrypted;
      });
    })
    .catch(function (err) {
      if (!panel._rows) {
        var cached = loadCache(name);
        if (cached) {
          OFFLINE[name] = true;
          return decryptRows(table, cached).then(function (decrypted) {
            panel._rows = decrypted;
            panel._query = q;
            panel._total = decrypted.length;
            return decrypted;
          });
        }
      }
      throw err;
    });
}

/* ---------------- relation labels + pickers (spec 3.8) ---------------- */
var RELCACHE = {};
function relationLabelFieldOf(table) {
  var label = table.fields.filter(function (f) { return ["TEXT", "EMAIL", "TEL"].indexOf(f.type) >= 0; })[0];
  return label ? label.name : "id";
}
function loadRelationOptions(relName) {
  if (RELCACHE[relName]) return Promise.resolve(RELCACHE[relName]);
  var relTable = TABLES[relName];
  if (!relTable) return Promise.resolve([]);
  var labelField = relationLabelFieldOf(relTable);
  var select = labelField === "id" ? "id" : "id," + pgName(labelField);
  return rest(relTable, pgName(relName) + "?select=" + select + "&order=" + pgName(labelField) + ".asc&limit=500")
    .then(function (rows) {
      var options = (Array.isArray(rows) ? rows : []).map(function (row) {
        return { id: row.id, label: labelField === "id" ? String(row.id).slice(0, 8) : String(row[pgName(labelField)] === null || row[pgName(labelField)] === undefined ? String(row.id).slice(0, 8) : row[pgName(labelField)]) };
      });
      /* Only cache a non-empty answer: an anonymous first load of
         a staff-only table returns [] and must not poison the
         picker after sign-in. */
      if (options.length > 0) RELCACHE[relName] = options;
      return options;
    })
    .catch(function () { return []; });
}
function relationLabel(relName, id) {
  var options = RELCACHE[relName];
  if (options) {
    for (var i = 0; i < options.length; i++) if (options[i].id === id) return options[i].label;
  }
  return String(id).slice(0, 8);
}
function fillRelationSelect(select, relName, value) {
  return loadRelationOptions(relName).then(function (options) {
    select.textContent = "";
    var placeholder = el("option", null, "Choose\u2026");
    placeholder.value = "";
    select.appendChild(placeholder);
    options.forEach(function (opt) {
      var option = el("option", null, opt.label);
      option.value = opt.id;
      if (String(value) === String(opt.id)) option.selected = true;
      select.appendChild(option);
    });
  });
}
function decryptRows(table, rows) {
  var encFields = table.fields.filter(function (f) { return f.encrypted; });
  if (!encFields.length) return Promise.resolve(rows);
  return Promise.all(rows.map(function (row) {
    var copy = {};
    Object.keys(row).forEach(function (k) { copy[k] = row[k]; });
    return Promise.all(encFields.map(function (f) {
      var value = row[pgName(f.name)];
      if (typeof value !== "string" || value === "") return Promise.resolve();
      var aad = table.name + "/" + f.name + "/" + row.id;
      var parsed = null;
      try { parsed = JSON.parse(value); } catch (e) {}
      var job = parsed && parsed.k === "sealed" ? unsealValueSb(table, aad, parsed) : decryptValue(value, aad, f.perUser === true);
      return job.then(function (plain) {
        copy[pgName(f.name)] = plain === null ? null : plain;
      });
    })).then(function () { return copy; });
  }));
}
function prepareFields(table, values, rowId) {
  var out = {};
  var jobs = [];
  table.fields.forEach(function (f) {
    var key = pgName(f.name);
    var value = values[f.name];
    if (value === undefined) return;
    /* OWNER columns fill from auth.uid() via the column default. */
    if (f.owner) return;
    if (f.type === "NUMBER" || f.type === "MONEY") value = value === "" ? null : Number(value);
    if (f.type === "BOOL") value = value === true || value === "true" || value === "on";
    if (f.relation && value === "") value = null;
    if (f.encrypted && value !== null && value !== "") {
      var aad = table.name + "/" + f.name + "/" + (rowId || "new");
      if (f.perUser) {
        if (encKeyUser) {
          jobs.push(encryptValue(value, aad, true).then(function (ct) { out[key] = ct; }));
        } else {
          jobs.push(Promise.reject(new Error("locked: sign in with your password to write PERUSER fields (they encrypt to your personal key)")));
        }
      } else if (encKey) {
        jobs.push(encryptValue(value, aad).then(function (ct) { out[key] = ct; }));
      } else if (table.sealKey) {
        jobs.push(sealValueSb(table, aad, value).then(function (ct) { out[key] = ct; }));
      } else {
        jobs.push(Promise.reject(new Error("locked: sign in with your password to write ENCRYPTED fields, or add SEALKEY to the DATA block so public submissions can be sealed to the owner")));
      }
    } else {
      out[key] = value;
    }
  });
  return Promise.all(jobs).then(function () { return out; });
}
function insertRecord(name, values) {
  var table = TABLES[name];
  /* The client mints the record id so ENCRYPTED fields can bind
     their AAD to the real id in the first write \u2014 anonymous
     submitters cannot PATCH afterwards (RLS forbids it), so a
     reseal-after-insert design would strand sealed values. */
  var clientId = crypto.randomUUID ? crypto.randomUUID() : null;
  return prepareFields(table, values, clientId).then(function (body) {
    if (clientId) body.id = clientId;
    return rest(table, pgName(name), { method: "POST", body: body, prefer: "return=representation" });
  }).then(function (rows) {
    var row = Array.isArray(rows) ? rows[0] : rows;
    if (row && row.id) {
      try { sessionStorage.setItem("kelik-sb-last:" + name, row.id); } catch (e) {}
    }
    return listRecords(name).then(function () { return row; });
  });
}
function updateRecord(name, id, values) {
  var table = TABLES[name];
  return prepareFields(table, values, id).then(function (body) {
    return rest(table, pgName(name) + "?id=eq." + encodeURIComponent(id), { method: "PATCH", body: body, prefer: "return=representation" });
  }).then(function () { return listRecords(name); });
}
function deleteRecord(name, id) {
  var table = TABLES[name];
  return rest(table, pgName(name) + "?id=eq." + encodeURIComponent(id), { method: "DELETE" })
    .then(function () { return listRecords(name); });
}
function setStatus(name, id, status) {
  var table = TABLES[name];
  return rest(table, pgName(name) + "?id=eq." + encodeURIComponent(id), {
    method: "PATCH", body: { status: status }, prefer: "return=representation",
  }).then(function () { return listRecords(name); });
}
function rpc(actionName, params) {
  var action = ACTIONS[actionName];
  var table = action ? TABLES[action.table] : anyTable();
  if (!table) return Promise.reject(new Error("unknown action " + actionName));
  var body = {};
  Object.keys(params || {}).forEach(function (k) { body["p_" + pgName(k)] = params[k]; });
  return rest(table, "rpc/kelik_" + pgName(actionName), { method: "POST", body: body });
}

/* ---------------- rendering ---------------- */
var PANELS = [];
function panelsFor(name) {
  return PANELS.filter(function (p) { return p.getAttribute("data-kelik-table") === name; });
}
function setStatusText(panel, text, isError) {
  var status = panel.querySelector(".kd-status");
  if (!status) return;
  status.textContent = text || "";
  status.className = "kd-status" + (isError ? " kd-error" : "");
}
function cellText(table, field, row) {
  var value = row[pgName(field.name)];
  if (value === null || value === undefined || value === "") {
    return field.encrypted ? "Locked" : "\u2014";
  }
  if (field.type === "BOOL") return value ? "Yes" : "No";
  if (field.relation) return relationLabel(field.relation, value);
  if (field.owner) {
    var me = session && session.user ? session.user.id : null;
    return me && String(value) === String(me) ? "You" : String(value).slice(0, 8);
  }
  return String(value);
}
function joinCellText(pair, row) {
  var related = row[pgName(pair.table)];
  if (Array.isArray(related)) related = related[0];
  if (!related || typeof related !== "object") return "\u2014";
  var value = related[pgName(pair.field)];
  if (value === null || value === undefined || value === "") return "\u2014";
  if (value === true) return "Yes";
  if (value === false) return "No";
  return String(value);
}
function rowMatchesFilter(panel, row) {
  var filter = panel.getAttribute("data-kelik-filter");
  if (!filter) return true;
  var eq = filter.indexOf("=");
  if (eq < 0) return true;
  var field = filter.slice(0, eq).trim();
  var want = filter.slice(eq + 1).trim();
  var actual = field === "status" ? row.status : row[pgName(field)];
  return String(actual === undefined || actual === null ? "" : actual) === want;
}
function renderTable(panel) {
  var name = panel.getAttribute("data-kelik-table");
  var table = TABLES[name];
  if (!table) return;
  var mount = panel.querySelector(".kd-mount");
  if (!mount) return;
  var q = panel._query || panelQuery(panel);
  var serverQueried = panel._rows !== undefined;
  var rows = serverQueried
    ? panel._rows
    : (RECORDS[name] || []).filter(function (row) { return rowMatchesFilter(panel, row); });
  /* Search box lives outside the mount so re-renders keep focus. */
  var tools = panel.querySelector(".kd-tools");
  if (q.searchFields.length && !tools) {
    tools = el("div", "kd-tools");
    var searchWrap = el("div", "kd-field kd-search");
    var searchInput = el("input");
    searchInput.type = "search";
    searchInput.placeholder = "Search\u2026";
    searchInput.setAttribute("aria-label", "Search records");
    searchInput.value = panel._search || "";
    var debounce = null;
    searchInput.addEventListener("input", function () {
      if (debounce) clearTimeout(debounce);
      debounce = setTimeout(function () {
        panel._search = searchInput.value;
        panel._page = 0;
        queryPanel(panel).then(function () { renderTable(panel); }, function (err) { setStatusText(panel, err.message, true); });
      }, 300);
    });
    searchWrap.appendChild(searchInput);
    tools.appendChild(searchWrap);
    mount.parentNode.insertBefore(tools, mount);
  }
  mount.textContent = "";
  if (OFFLINE[name]) mount.appendChild(el("span", "kd-offline", "Offline \u2014 showing last synced records."));
  var editable = panel.getAttribute("data-kelik-editable") === "true" && state().signedIn;
  var rowcall = panel.getAttribute("data-kelik-rowcall");
  var rowcallLabel = panel.getAttribute("data-kelik-rowcall-label") || (rowcall ? labelFor(rowcall) : "");
  var hasStatus = table.submit === "queue" || rows.some(function (r) { return r.status !== undefined; });
  var tableEl = el("table", "kd-table");
  var thead = el("thead");
  var headRow = el("tr");
  table.fields.forEach(function (f) { headRow.appendChild(el("th", null, labelFor(f.name))); });
  q.joins.forEach(function (pair) { headRow.appendChild(el("th", null, joinHeader(pair))); });
  if (hasStatus) headRow.appendChild(el("th", null, "Status"));
  if (editable || (rowcall && state().signedIn)) headRow.appendChild(el("th", null, ""));
  thead.appendChild(headRow);
  tableEl.appendChild(thead);
  var tbody = el("tbody");
  if (rows.length === 0) {
    var emptyRow = el("tr");
    var cell = el("td", null, state().signedIn || table.public ? "No records yet." : "Sign in to view these records.");
    cell.colSpan = table.fields.length + q.joins.length + 2;
    emptyRow.appendChild(cell);
    tbody.appendChild(emptyRow);
  }
  rows.forEach(function (row) {
    var tr = el("tr");
    table.fields.forEach(function (f) {
      var td = el("td", null, cellText(table, f, row));
      if (f.encrypted && row[pgName(f.name)] === null) td.className = "kd-locked";
      tr.appendChild(td);
    });
    q.joins.forEach(function (pair) {
      tr.appendChild(el("td", null, joinCellText(pair, row)));
    });
    if (hasStatus) tr.appendChild(el("td", null, row.status ? labelFor(row.status) : "\u2014"));
    if (editable || (rowcall && state().signedIn)) {
      var actions = el("td", "kd-row-actions");
      if (rowcall && state().signedIn) {
        var callBtn = el("button", "kd-btn kd-small kd-primary", rowcallLabel);
        callBtn.type = "button";
        callBtn.addEventListener("click", function () {
          callBtn.disabled = true;
          rpc(rowcall, { id: row.id, qty: 1 })
            .then(function () {
              setStatusText(panel, "Done.");
              return refreshAll();
            })
            .catch(function (err) { setStatusText(panel, err.message, true); })
            .then(function () { callBtn.disabled = false; });
        });
        actions.appendChild(callBtn);
      }
      if (editable && hasStatus && row.status === "pending") {
        var approve = el("button", "kd-btn kd-small", "Approve");
        approve.type = "button";
        approve.addEventListener("click", function () {
          setStatus(name, row.id, "approved").then(function () { renderAll(); }, function (err) { setStatusText(panel, err.message, true); });
        });
        actions.appendChild(approve);
        var reject = el("button", "kd-btn kd-small kd-danger", "Reject");
        reject.type = "button";
        reject.addEventListener("click", function () {
          setStatus(name, row.id, "rejected").then(function () { renderAll(); }, function (err) { setStatusText(panel, err.message, true); });
        });
        actions.appendChild(reject);
      }
      if (editable) {
        var editBtn = el("button", "kd-btn kd-small", "Edit");
        editBtn.type = "button";
        editBtn.addEventListener("click", function () { openEditor(panel, table, row); });
        actions.appendChild(editBtn);
        var delBtn = el("button", "kd-btn kd-small kd-danger", "Delete");
        delBtn.type = "button";
        delBtn.addEventListener("click", function () {
          deleteRecord(name, row.id).then(function () { renderAll(); }, function (err) { setStatusText(panel, err.message, true); });
        });
        actions.appendChild(delBtn);
      }
      tr.appendChild(actions);
    }
    tbody.appendChild(tr);
  });
  tableEl.appendChild(tbody);
  mount.appendChild(tableEl);
  if (q.pageSize && serverQueried) {
    var total = panel._total || 0;
    var pages = Math.max(1, Math.ceil(total / q.pageSize));
    var page = Math.min(panel._page || 0, pages - 1);
    var pager = el("div", "kd-pager");
    var prev = el("button", "kd-btn kd-small", "Previous");
    prev.type = "button";
    prev.disabled = page <= 0;
    prev.addEventListener("click", function () {
      panel._page = Math.max(0, page - 1);
      queryPanel(panel).then(function () { renderTable(panel); }, function (err) { setStatusText(panel, err.message, true); });
    });
    pager.appendChild(prev);
    pager.appendChild(el("span", "kd-page-note", "Page " + (page + 1) + " of " + pages + " (" + total + " records)"));
    var next = el("button", "kd-btn kd-small", "Next");
    next.type = "button";
    next.disabled = page >= pages - 1;
    next.addEventListener("click", function () {
      panel._page = Math.min(pages - 1, page + 1);
      queryPanel(panel).then(function () { renderTable(panel); }, function (err) { setStatusText(panel, err.message, true); });
    });
    pager.appendChild(next);
    mount.appendChild(pager);
  }
  if (editable) {
    var bar = el("div", "kd-actions");
    var add = el("button", "kd-btn kd-primary", "Add record");
    add.type = "button";
    add.addEventListener("click", function () { openEditor(panel, table, null); });
    bar.appendChild(add);
    mount.appendChild(bar);
  }
  setStatusText(panel, "");
}
function openEditor(panel, table, row) {
  var mount = panel.querySelector(".kd-mount");
  if (!mount) return;
  var existing = mount.querySelector(".kd-editor");
  if (existing) existing.remove();
  var form = el("form", "kd-editor");
  table.fields.forEach(function (f) {
    if (f.owner) return; /* OWNER fills from auth.uid() */
    var wrap = el("div", "kd-field");
    wrap.appendChild(el("label", null, labelFor(f.name)));
    var input = fieldInput(f, row ? row[pgName(f.name)] : "");
    wrap.appendChild(input);
    form.appendChild(wrap);
  });
  var save = el("button", "kd-btn kd-primary", row ? "Save changes" : "Add record");
  save.type = "submit";
  form.appendChild(save);
  var cancel = el("button", "kd-btn", "Cancel");
  cancel.type = "button";
  cancel.addEventListener("click", function () { form.remove(); });
  form.appendChild(cancel);
  form.addEventListener("submit", function (event) {
    event.preventDefault();
    var values = readFormValues(form, table);
    var job = row ? updateRecord(table.name, row.id, values) : insertRecord(table.name, values);
    job.then(function () { renderAll(); }, function (err) { setStatusText(panel, err.message, true); });
  });
  mount.appendChild(form);
}
function fieldInput(field, value) {
  var input;
  if (field.relation) {
    input = el("select");
    input.setAttribute("data-kelik-relation", field.relation);
    var placeholder = el("option", null, "Choose\u2026");
    placeholder.value = "";
    input.appendChild(placeholder);
    fillRelationSelect(input, field.relation, value);
  } else if (field.type === "CHOICE" && field.choices) {
    input = el("select");
    field.choices.forEach(function (choice) {
      var opt = el("option", null, choice);
      opt.value = choice;
      if (String(value) === choice) opt.selected = true;
      input.appendChild(opt);
    });
  } else if (field.type === "BOOL") {
    input = el("input");
    input.type = "checkbox";
    input.checked = value === true;
  } else {
    input = el("input");
    input.type = field.type === "EMAIL" ? "email" : field.type === "TEL" ? "tel" : field.type === "NUMBER" || field.type === "MONEY" ? "number" : field.type === "DATE" ? "date" : field.type === "PASSWORD" ? "password" : "text";
    if (field.type === "MONEY") input.step = "0.01";
    input.value = value === null || value === undefined ? "" : String(value);
  }
  input.name = field.name;
  input.setAttribute("data-field", field.name);
  if (field.required) input.required = true;
  return input;
}
function readFormValues(form, table) {
  var values = {};
  table.fields.forEach(function (f) {
    var input = form.querySelector('[data-field="' + f.name + '"]');
    if (!input) return;
    values[f.name] = f.type === "BOOL" ? input.checked : input.value;
  });
  return values;
}
function wireForm(panel) {
  var name = panel.getAttribute("data-kelik-table");
  var table = TABLES[name];
  if (!table) return;
  var form = panel.querySelector(".kd-form");
  if (!form || form.getAttribute("data-kelik-wired")) return;
  form.setAttribute("data-kelik-wired", "1");
  /* Upgrade CHOICE/BOOL inputs the static skeleton rendered as text. */
  table.fields.forEach(function (f) {
    if (f.relation) {
      var select = form.querySelector('[data-field="' + f.name + '"]');
      if (select) fillRelationSelect(select, f.relation, "");
      return;
    }
    if (f.type !== "CHOICE" && f.type !== "BOOL") return;
    var old = form.querySelector('[data-field="' + f.name + '"]');
    if (!old) return;
    var replacement = fieldInput(f, "");
    replacement.id = old.id;
    old.parentNode.replaceChild(replacement, old);
  });
  form.addEventListener("submit", function (event) {
    event.preventDefault();
    var values = readFormValues(form, table);
    setStatusText(panel, "Sending\u2026");
    insertRecord(name, values)
      .then(function () {
        setStatusText(panel, table.submit === "queue" ? "Thank you \u2014 your entry was received and is awaiting review." : "Thank you \u2014 your entry was received.");
        form.reset();
        renderAll();
      })
      .catch(function (err) { setStatusText(panel, err.message, true); });
  });
}

/* ---------------- sign-in bar ---------------- */
var signInBar = null;
function renderSignIn() {
  if (CFG.login !== "supabase") return;
  if (!signInBar) {
    signInBar = el("section", "kd-signin");
    signInBar.setAttribute("data-kelik-signin", "supabase");
    var first = PANELS[0];
    if (first && first.parentNode) first.parentNode.insertBefore(signInBar, first);
    else document.body.appendChild(signInBar);
  }
  signInBar.textContent = "";
  var st = state();
  if (st.signedIn) {
    signInBar.appendChild(el("p", "kd-signin-note", "Signed in" + (st.email ? " as " + st.email : "") + (st.role ? " (" + st.role + ")" : "") + "."));
    var out = el("button", "kd-btn", "Sign out");
    out.type = "button";
    out.addEventListener("click", function () { signOut(); });
    signInBar.appendChild(out);
    return;
  }
  var emailWrap = el("div", "kd-field");
  emailWrap.appendChild(el("label", null, "Email"));
  var email = el("input");
  email.type = "email";
  email.autocomplete = "email";
  emailWrap.appendChild(email);
  signInBar.appendChild(emailWrap);
  var passWrap = el("div", "kd-field");
  passWrap.appendChild(el("label", null, "Password"));
  var pass = el("input");
  pass.type = "password";
  pass.autocomplete = "current-password";
  passWrap.appendChild(pass);
  signInBar.appendChild(passWrap);
  var signInBtn = el("button", "kd-btn kd-primary", "Sign in");
  signInBtn.type = "button";
  var status = el("p", "kd-signin-note", "Staff sign-in. Your session stays in this browser; row-level security decides what your role may see and change.");
  signInBtn.addEventListener("click", function () {
    signInBtn.disabled = true;
    signIn(email.value, pass.value)
      .then(function () { status.textContent = "Signed in."; })
      .catch(function (err) { status.textContent = err.message; })
      .then(function () { signInBtn.disabled = false; });
  });
  signInBar.appendChild(signInBtn);
  var magic = el("button", "kd-btn", "Email me a sign-in link");
  magic.type = "button";
  magic.addEventListener("click", function () {
    magic.disabled = true;
    magicLink(email.value)
      .then(function () { status.textContent = "Check your email for the sign-in link."; })
      .catch(function (err) { status.textContent = err.message; })
      .then(function () { magic.disabled = false; });
  });
  signInBar.appendChild(magic);
  signInBar.appendChild(status);
}

/* ---------------- CALL + PAYBUTTON ---------------- */
function wireCalls() {
  document.querySelectorAll("[data-kelik-call]").forEach(function (btn) {
    if (btn.getAttribute("data-kelik-wired")) return;
    btn.setAttribute("data-kelik-wired", "1");
    btn.addEventListener("click", function () {
      var actionName = btn.getAttribute("data-kelik-call");
      var params = {};
      Array.prototype.forEach.call(btn.attributes, function (attr) {
        if (attr.name.indexOf("data-param-") === 0) {
          var key = attr.name.slice("data-param-".length);
          params[key] = /^\\d+$/.test(attr.value) ? Number(attr.value) : attr.value;
        }
      });
      var status = btn.parentNode ? btn.parentNode.querySelector(".kd-status") : null;
      btn.disabled = true;
      rpc(actionName, params)
        .then(function () {
          if (status) { status.textContent = "Done."; status.className = "kd-status"; }
          return refreshAll();
        })
        .catch(function (err) {
          if (status) { status.textContent = err.message; status.className = "kd-status kd-error"; }
        })
        .then(function () { btn.disabled = false; });
    });
  });
}
function lastRecordId(tableName) {
  try { return sessionStorage.getItem("kelik-sb-last:" + tableName); } catch (e) { return null; }
}
function payHref(anchor) {
  var direct = anchor.getAttribute("data-kelik-pay-link");
  if (direct) return withRef(direct, anchor);
  var payment = PAYMENTS[0];
  if (!payment || !payment.links || !payment.links.length) return null;
  var amountField = anchor.getAttribute("data-kelik-pay-amount");
  var orderTable = anchor.getAttribute("data-kelik-pay-order");
  var chosen = null;
  if (amountField && orderTable && RECORDS[orderTable]) {
    var id = lastRecordId(orderTable);
    var row = RECORDS[orderTable].filter(function (r) { return r.id === id; })[0] || RECORDS[orderTable][RECORDS[orderTable].length - 1];
    if (row) {
      var amount = Number(row[pgName(amountField)]);
      chosen = payment.links.filter(function (l) { return l.amount !== "" && Number(l.amount) === amount; })[0] || null;
    }
  }
  if (!chosen) chosen = payment.links.filter(function (l) { return l.amount === ""; })[0] || payment.links[0];
  return chosen ? withRef(chosen.url, anchor) : null;
}
function withRef(url, anchor) {
  var orderTable = anchor.getAttribute("data-kelik-pay-order");
  if (!orderTable) return url;
  var id = lastRecordId(orderTable);
  if (!id) return url;
  return url + (url.indexOf("?") >= 0 ? "&" : "?") + "client_reference_id=" + encodeURIComponent(id);
}
function wirePay() {
  document.querySelectorAll("[data-kelik-pay]").forEach(function (anchor) {
    var href = payHref(anchor);
    if (href) anchor.setAttribute("href", href);
  });
  /* Paid return: ?kelik_paid=<order-id> marks the order paid when
     RLS allows; otherwise say so honestly (webhook confirms). */
  try {
    var params = new URLSearchParams(location.search);
    var paidId = params.get("kelik_paid");
    if (paidId) {
      var anchor = document.querySelector("[data-kelik-pay-order]");
      var orderTable = anchor ? anchor.getAttribute("data-kelik-pay-order") : null;
      var statusEls = document.querySelectorAll("[data-kelik-pay-status]");
      var announce = function (text) {
        statusEls.forEach(function (s) { s.textContent = text; });
      };
      if (orderTable && TABLES[orderTable]) {
        setStatus(orderTable, paidId, "paid")
          .then(function () { announce("Payment received \u2014 thank you!"); renderAll(); })
          .catch(function () { announce("Payment received \u2014 thank you! The owner will confirm your order shortly."); });
      } else {
        announce("Payment received \u2014 thank you!");
      }
    }
  } catch (e) {}
}

/* ---------------- realtime + refresh ---------------- */
var sockets = [];
function subscribeLive(name) {
  var table = TABLES[name];
  var base = baseOf(table);
  var wsBase = base.replace(/^http/, "ws");
  var url = wsBase + "/realtime/v1/websocket?apikey=" + encodeURIComponent(table.supabase.anonKey) + "&vsn=1.0.0";
  var socket;
  try { socket = new WebSocket(url); } catch (e) { return; }
  sockets.push(socket);
  var ref = 0;
  var heartbeat = null;
  socket.addEventListener("open", function () {
    ref += 1;
    socket.send(JSON.stringify({
      topic: "realtime:public:" + pgName(name),
      event: "phx_join",
      payload: { config: { postgres_changes: [{ event: "*", schema: "public", table: pgName(name) }] } },
      ref: String(ref),
    }));
    heartbeat = setInterval(function () {
      ref += 1;
      try { socket.send(JSON.stringify({ topic: "phoenix", event: "heartbeat", payload: {}, ref: String(ref) })); } catch (e) {}
    }, 25000);
  });
  socket.addEventListener("message", function (event) {
    try {
      var msg = JSON.parse(event.data);
      if (msg.event === "postgres_changes") {
        refreshAll().catch(function () {});
      }
    } catch (e) {}
  });
  socket.addEventListener("close", function () {
    if (heartbeat) clearInterval(heartbeat);
    setTimeout(function () { subscribeLive(name); }, 5000);
  });
  /* Polling fallback keeps LIVE honest even if the socket drops. */
  setInterval(function () {
    refreshAll().catch(function () {});
  }, POLL_MS);
}
function refillRelationSelects() {
  document.querySelectorAll("select[data-kelik-relation]").forEach(function (select) {
    var relName = select.getAttribute("data-kelik-relation");
    if (!relName) return;
    var current = select.value;
    fillRelationSelect(select, relName, current);
  });
}
function refreshAll() {
  var jobs = Object.keys(TABLES).map(function (name) {
    return listRecords(name).catch(function (err) {
      panelsFor(name).forEach(function (p) { setStatusText(p, err.message, true); });
    });
  });
  PANELS.forEach(function (panel) {
    if (panel.getAttribute("data-kelik-view") !== "table") return;
    jobs.push(queryPanel(panel).catch(function (err) { setStatusText(panel, err.message, true); }));
  });
  return Promise.all(jobs).then(function () { refillRelationSelects(); renderAll(); });
}
function renderStats(panel) {
  var name = panel.getAttribute("data-kelik-table");
  var table = TABLES[name];
  if (!table) return;
  var rows = RECORDS[name] || [];
  panel.querySelectorAll("[data-kelik-stat-value]").forEach(function (node) {
    var key = node.getAttribute("data-kelik-stat-value");
    if (key === "count") {
      node.textContent = String(rows.length);
    } else if (key === "recent") {
      var latest = "";
      rows.forEach(function (r) {
        var created = r.created_at || r.created || "";
        if (created && created > latest) latest = created;
      });
      node.textContent = latest ? String(latest).slice(0, 10) : "\u2014";
    } else if (key.indexOf("sum:") === 0) {
      var fieldName = key.slice(4);
      var field = null;
      table.fields.forEach(function (f) { if (f.name === fieldName) field = f; });
      if (!field) { node.textContent = "\u2014"; return; }
      if (field.encrypted && !encKey && !encKeyUser) {
        node.textContent = "";
        node.appendChild(el("span", "kd-locked", "Locked"));
        return;
      }
      var total = 0;
      var locked = false;
      rows.forEach(function (r) {
        var value = r[pgName(fieldName)];
        if (value === null || value === undefined || value === "") {
          if (field.encrypted) locked = true;
          return;
        }
        var n = Number(value);
        if (Number.isFinite(n)) total += n;
      });
      if (locked) {
        node.textContent = "";
        node.appendChild(el("span", "kd-locked", "Locked"));
      } else {
        node.textContent = field.type === "MONEY" ? total.toFixed(2) : String(total);
      }
    }
  });
  setStatusText(panel, rows.length + (rows.length === 1 ? " record" : " records") + (OFFLINE[name] ? " (offline copy)" : ""));
}
function renderAll() {
  renderSignIn();
  PANELS.forEach(function (panel) {
    var view = panel.getAttribute("data-kelik-view");
    if (view === "table") renderTable(panel);
    else if (view === "stats") renderStats(panel);
    else wireForm(panel);
  });
  wireCalls();
  wirePay();
}

/* ---------------- boot ---------------- */
PANELS = Array.prototype.slice.call(document.querySelectorAll("[data-kelik-table]")).filter(function (p) {
  return !!TABLES[p.getAttribute("data-kelik-table")];
});
var ready = fetchRole()
  .then(function () {
    /* Preload relation labels so RELATION cells render names. */
    var rels = {};
    Object.keys(TABLES).forEach(function (name) {
      TABLES[name].fields.forEach(function (f) { if (f.relation) rels[f.relation] = true; });
    });
    return Promise.all(Object.keys(rels).map(function (rel) { return loadRelationOptions(rel); }));
  })
  .then(function () { return refreshAll(); })
  .then(function () {
    Object.keys(TABLES).forEach(function (name) {
      if (TABLES[name].live) subscribeLive(name);
    });
    return state();
  });
window.KelikSupabase = {
  ready: ready,
  signIn: signIn,
  signOut: signOut,
  magicLink: magicLink,
  getRecords: function (name) { return RECORDS[name] || []; },
  listRecords: listRecords,
  insertRecord: insertRecord,
  updateRecord: updateRecord,
  deleteRecord: deleteRecord,
  setStatus: setStatus,
  rpc: rpc,
  importSealKey: importSealKey,
  refresh: refreshAll,
  state: state,
};
})();
`;function ai(){return ac}var ac=`(function () {
"use strict";
var cfgEl = document.getElementById("kelik-data-config");
if (!cfgEl) return;
var CFG;
try { CFG = JSON.parse(cfgEl.textContent || "{}"); } catch (e) { return; }
var TABLES = {};
(CFG.tables || []).forEach(function (t) {
  if (t && (t.backend === "mysql" || t.backend === "postgres") && typeof t.name === "string" && t.sql && typeof t.sql.apiUrl === "string" && Array.isArray(t.fields)) {
    TABLES[t.name] = t;
  }
});
if (Object.keys(TABLES).length === 0) return;

var API_OVERRIDE = null;
(function () {
  var override = typeof window !== "undefined" && window.KELIK_SQL_API;
  if (typeof override !== "string" || override === "") return;
  try {
    var u = new URL(override);
    var loopback = u.hostname === "localhost" || u.hostname === "127.0.0.1" || u.hostname === "::1" || u.hostname === "[::1]";
    if (loopback) API_OVERRIDE = override.replace(/\\/+$/, "");
  } catch (e) {}
})();

function baseOf(table) { return API_OVERRIDE || String(table.sql.apiUrl || "").replace(/\\/+$/, ""); }
function el(tag, cls, text) {
  var node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined && text !== null) node.textContent = text;
  return node;
}
function labelFor(name) {
  var spaced = String(name).replace(/[_-]+/g, " ").trim();
  return spaced === "" ? name : spaced.charAt(0).toUpperCase() + spaced.slice(1);
}
function fieldOf(table, name) {
  for (var i = 0; i < table.fields.length; i++) if (table.fields[i].name === name) return table.fields[i];
  return null;
}

/* ---------------- session + keys ---------------- */
var SESSION_KEY = "kelik-sql-session";
var TOKENS = {}; /* base -> {token, user} */
var KEYS = {}; /* base -> AES-GCM key from the sign-in password */
var KEYS_USER = {}; /* base -> per-user key for PERUSER fields */
try {
  var raw = sessionStorage.getItem(SESSION_KEY);
  if (raw) TOKENS = JSON.parse(raw) || {};
} catch (e) {}
function saveSession() {
  try {
    if (Object.keys(TOKENS).length) sessionStorage.setItem(SESSION_KEY, JSON.stringify(TOKENS));
    else sessionStorage.removeItem(SESSION_KEY);
  } catch (e) {}
}
function userFor(table) {
  var entry = TOKENS[baseOf(table)];
  return entry ? entry.user : null;
}
function anyUser() {
  var bases = Object.keys(TOKENS);
  return bases.length ? TOKENS[bases[0]].user : null;
}
function deriveKey(password, base, userId) {
  var saltText = userId ? "kelik-data:" + base + ":user:" + userId : "kelik-data:" + base;
  var enc = new TextEncoder();
  return crypto.subtle
    .importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"])
    .then(function (material) {
      return crypto.subtle.deriveBits({ name: "PBKDF2", salt: enc.encode(saltText), iterations: 600000, hash: "SHA-256" }, material, 256);
    })
    .then(function (bits) { return crypto.subtle.importKey("raw", bits, "HKDF", false, ["deriveKey"]); })
    .then(function (hkdfKey) {
      return crypto.subtle.deriveKey(
        { name: "HKDF", hash: "SHA-256", salt: enc.encode(saltText), info: enc.encode(userId ? "kelik-field-v2-peruser" : "kelik-field-v2") },
        hkdfKey,
        { name: "AES-GCM", length: 256 },
        false,
        ["encrypt", "decrypt"],
      );
    });
}
function b64(bytes) {
  var s = "";
  bytes.forEach(function (b) { s += String.fromCharCode(b); });
  return btoa(s);
}
function unb64(text) {
  var s = atob(text);
  var out = new Uint8Array(s.length);
  for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
function encryptValue(table, plain, aad, perUser) {
  var key = perUser ? KEYS_USER[baseOf(table)] : KEYS[baseOf(table)];
  if (!key) return Promise.reject(new Error("locked"));
  var iv = crypto.getRandomValues(new Uint8Array(12));
  return crypto.subtle
    .encrypt({ name: "AES-GCM", iv: iv, additionalData: new TextEncoder().encode(aad) }, key, new TextEncoder().encode(String(plain)))
    .then(function (ct) { return JSON.stringify({ k: "aes-gcm", iv: b64(iv), ct: b64(new Uint8Array(ct)) }); });
}
function decryptValue(table, stored, aad, perUser) {
  var key = perUser ? KEYS_USER[baseOf(table)] : KEYS[baseOf(table)];
  if (!key) return Promise.resolve(null);
  var parsed;
  try { parsed = JSON.parse(stored); } catch (e) { return Promise.resolve(null); }
  if (!parsed || parsed.k !== "aes-gcm") return Promise.resolve(null);
  return crypto.subtle
    .decrypt({ name: "AES-GCM", iv: unb64(parsed.iv), additionalData: new TextEncoder().encode(aad) }, key, unb64(parsed.ct))
    .then(function (pt) { return new TextDecoder().decode(pt); })
    .catch(function () { return null; });
}

/* Sealed queue submissions (same construction as the Supabase
   backend): ENCRYPTED fields seal to the owner's X25519 public
   key; the owner imports the private half once. */
var sealPrivate = null;
try { sealPrivate = localStorage.getItem("kelik-sql-sealkey"); } catch (e) {}
function importSealPublic(b64text) {
  return crypto.subtle.importKey("raw", unb64(b64text.trim()), { name: "X25519" }, false, []);
}
function importSealPrivate(b64text) {
  var prefix = [0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x6e, 0x04, 0x22, 0x04, 0x20];
  var rawBytes = unb64(b64text.trim());
  var der = new Uint8Array(prefix.length + rawBytes.length);
  der.set(prefix, 0);
  der.set(rawBytes, prefix.length);
  return crypto.subtle.importKey("pkcs8", der, { name: "X25519" }, false, ["deriveBits"]);
}
function sealAesKey(shared, table) {
  return crypto.subtle.importKey("raw", shared, "HKDF", false, ["deriveKey"]).then(function (material) {
    return crypto.subtle.deriveKey(
      { name: "HKDF", hash: "SHA-256", salt: new TextEncoder().encode("kelik-seal:" + baseOf(table)), info: new TextEncoder().encode("kelik-sealed-field-v2") },
      material,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
  });
}
function sealValue(table, aad, plain) {
  return importSealPublic(table.sealKey).then(function (ownerPublic) {
    return crypto.subtle.generateKey({ name: "X25519" }, true, ["deriveBits"]).then(function (ephemeral) {
      return crypto.subtle.deriveBits({ name: "X25519", public: ownerPublic }, ephemeral.privateKey, 256).then(function (shared) {
        return sealAesKey(shared, table).then(function (key) {
          var iv = crypto.getRandomValues(new Uint8Array(12));
          return crypto.subtle
            .encrypt({ name: "AES-GCM", iv: iv, additionalData: new TextEncoder().encode(aad) }, key, new TextEncoder().encode(String(plain)))
            .then(function (ct) {
              return crypto.subtle.exportKey("raw", ephemeral.publicKey).then(function (epk) {
                return JSON.stringify({ k: "sealed", v: 2, epk: b64(new Uint8Array(epk)), iv: b64(iv), ct: b64(new Uint8Array(ct)) });
              });
            });
        });
      });
    });
  });
}
function unsealValue(table, aad, parsed) {
  if (!sealPrivate) return Promise.resolve(null);
  return importSealPrivate(sealPrivate)
    .then(function (privateKey) {
      return importSealPublic(parsed.epk).then(function (ephemeralPublic) {
        return crypto.subtle.deriveBits({ name: "X25519", public: ephemeralPublic }, privateKey, 256);
      });
    })
    .then(function (shared) { return sealAesKey(shared, table); })
    .then(function (key) {
      return crypto.subtle.decrypt(
        { name: "AES-GCM", iv: unb64(parsed.iv), additionalData: new TextEncoder().encode(aad) },
        key,
        unb64(parsed.ct),
      );
    })
    .then(function (pt) { return new TextDecoder().decode(pt); })
    .catch(function () { return null; });
}

/* ---------------- API client ---------------- */
function apiFetch(table, path, options) {
  options = options || {};
  var headers = { "Content-Type": "application/json" };
  var entry = TOKENS[baseOf(table)];
  if (entry && entry.token) headers.Authorization = "Bearer " + entry.token;
  return fetch(baseOf(table) + path, {
    method: options.method || "GET",
    headers: headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  }).then(function (r) {
    return r.text().then(function (text) {
      var body = null;
      try { body = text ? JSON.parse(text) : null; } catch (e) {}
      if (!r.ok) {
        var msg = (body && body.error && body.error.message) || ("Request failed (" + r.status + ")");
        var err = new Error(msg);
        err.status = r.status;
        throw err;
      }
      return body;
    });
  });
}
function uniqueBases() {
  var seen = {};
  var out = [];
  Object.keys(TABLES).forEach(function (name) {
    var base = baseOf(TABLES[name]);
    if (!seen[base]) { seen[base] = true; out.push(base); }
  });
  return out;
}
function signIn(email, password) {
  var bases = uniqueBases();
  var jobs = bases.map(function (base) {
    var table = null;
    Object.keys(TABLES).forEach(function (name) { if (baseOf(TABLES[name]) === base) table = TABLES[name]; });
    return apiFetch(table, "/auth/login", { method: "POST", body: { email: email, password: password } }).then(function (body) {
      TOKENS[base] = { token: body.token, user: body.user };
      return Promise.all([
        deriveKey(password, base, null).then(function (key) { KEYS[base] = key; }),
        deriveKey(password, base, body.user.id).then(function (key) { KEYS_USER[base] = key; }),
      ]);
    });
  });
  return Promise.all(jobs).then(function () {
    saveSession();
    return refreshAll().then(function () { return state(); });
  });
}
function signOut() {
  TOKENS = {};
  KEYS = {};
  KEYS_USER = {};
  saveSession();
  return refreshAll().then(function () { return state(); });
}
function state() {
  var user = anyUser();
  return { signedIn: !!user, user: user };
}

/* ---------------- records ---------------- */
var RECORDS = {};
function decryptRows(table, rows) {
  var encFields = table.fields.filter(function (f) { return f.encrypted; });
  if (!encFields.length) return Promise.resolve(rows);
  return Promise.all(rows.map(function (row) {
    var copy = {};
    Object.keys(row).forEach(function (k) { copy[k] = row[k]; });
    return Promise.all(encFields.map(function (f) {
      var value = row[f.name];
      if (typeof value !== "string" || value === "") return Promise.resolve();
      var aad = table.name + "/" + f.name + "/" + row.id;
      var parsed = null;
      try { parsed = JSON.parse(value); } catch (e) {}
      var job = parsed && parsed.k === "sealed" ? unsealValue(table, aad, parsed) : decryptValue(table, value, aad, f.perUser === true);
      return job.then(function (plain) { copy[f.name] = plain; });
    })).then(function () { return copy; });
  }));
}
function listRecords(name) {
  var table = TABLES[name];
  if (!table) return Promise.reject(new Error("unknown table " + name));
  return apiFetch(table, "/tables/" + encodeURIComponent(name) + "?limit=500&sort=created_at:asc").then(function (body) {
    var rows = body && Array.isArray(body.records) ? body.records : [];
    return decryptRows(table, rows).then(function (decrypted) {
      RECORDS[name] = decrypted;
      return decrypted;
    });
  });
}
function panelQuery(panel) {
  var joins = [];
  var joinAttr = panel.getAttribute("data-kelik-join");
  if (joinAttr) {
    joinAttr.split(",").forEach(function (pair) {
      var dot = pair.indexOf(".");
      if (dot > 0) joins.push({ table: pair.slice(0, dot).trim(), field: pair.slice(dot + 1).trim() });
    });
  }
  var pageAttr = parseInt(panel.getAttribute("data-kelik-page") || "", 10);
  var searchAttr = panel.getAttribute("data-kelik-search") || "";
  var sortAttr = panel.getAttribute("data-kelik-sort") || "";
  var sort = null;
  if (sortAttr.trim()) {
    var parts = sortAttr.trim().split(/\\s+/);
    sort = { field: parts[0], dir: (parts[1] || "asc").toLowerCase() === "desc" ? "desc" : "asc" };
  }
  return {
    joins: joins,
    pageSize: Number.isInteger(pageAttr) && pageAttr > 0 ? pageAttr : null,
    searchFields: searchAttr.split(",").map(function (s) { return s.trim(); }).filter(function (s) { return s !== ""; }),
    sort: sort,
    filter: panel.getAttribute("data-kelik-filter") || null,
  };
}
function queryPanel(panel) {
  var name = panel.getAttribute("data-kelik-table");
  var table = TABLES[name];
  var q = panelQuery(panel);
  var params = new URLSearchParams();
  params.set("limit", String(q.pageSize || 500));
  params.set("offset", String((panel._page || 0) * (q.pageSize || 500)));
  if (q.filter) params.set("filter", q.filter);
  if (panel._search && q.searchFields.length) {
    params.set("search", panel._search);
    params.set("searchFields", q.searchFields.join(","));
  }
  if (q.sort) params.set("sort", q.sort.field + ":" + q.sort.dir);
  return apiFetch(table, "/tables/" + encodeURIComponent(name) + "?" + params.toString()).then(function (body) {
    var rows = body && Array.isArray(body.records) ? body.records : [];
    panel._total = body && typeof body.total === "number" ? body.total : rows.length;
    return decryptRows(table, rows).then(function (decrypted) {
      panel._rows = decrypted;
      return decrypted;
    });
  });
}
function prepareFields(table, values, rowId) {
  var out = {};
  var jobs = [];
  table.fields.forEach(function (f) {
    var value = values[f.name];
    if (value === undefined) return;
    if (f.owner) return;
    if (f.type === "NUMBER" || f.type === "MONEY") value = value === "" ? null : Number(value);
    if (f.type === "BOOL") value = value === true || value === "true" || value === "on";
    if (f.relation && value === "") value = null;
    if (f.encrypted && value !== null && value !== "") {
      var aad = table.name + "/" + f.name + "/" + (rowId || "new");
      if (f.perUser) {
        if (KEYS_USER[baseOf(table)]) jobs.push(encryptValue(table, value, aad, true).then(function (ct) { out[f.name] = ct; }));
        else jobs.push(Promise.reject(new Error("locked: sign in with your password to write PERUSER fields")));
      } else if (KEYS[baseOf(table)]) {
        jobs.push(encryptValue(table, value, aad, false).then(function (ct) { out[f.name] = ct; }));
      } else if (table.sealKey) {
        jobs.push(sealValue(table, aad, value).then(function (ct) { out[f.name] = ct; }));
      } else {
        jobs.push(Promise.reject(new Error("locked: sign in with your password to write ENCRYPTED fields, or add SEALKEY to the DATA block")));
      }
    } else {
      out[f.name] = value;
    }
  });
  return Promise.all(jobs).then(function () { return out; });
}
function createRecord(name, values, mode) {
  var table = TABLES[name];
  var clientId = crypto.randomUUID ? crypto.randomUUID() : null;
  return prepareFields(table, values, clientId).then(function (fields) {
    var body = { fields: fields };
    if (clientId) body.id = clientId;
    if (mode) body.mode = mode;
    return apiFetch(table, "/tables/" + encodeURIComponent(name), { method: "POST", body: body });
  }).then(function (body) {
    return listRecords(name).then(function () { return body && body.record ? body.record : null; });
  });
}
function updateRecord(name, id, values) {
  var table = TABLES[name];
  return prepareFields(table, values, id).then(function (fields) {
    return apiFetch(table, "/tables/" + encodeURIComponent(name) + "/" + encodeURIComponent(id), { method: "PATCH", body: { fields: fields } });
  }).then(function () { return listRecords(name); });
}
function deleteRecord(name, id) {
  var table = TABLES[name];
  return apiFetch(table, "/tables/" + encodeURIComponent(name) + "/" + encodeURIComponent(id), { method: "DELETE" })
    .then(function () { return listRecords(name); });
}
function setStatus(name, id, status) {
  var table = TABLES[name];
  return apiFetch(table, "/tables/" + encodeURIComponent(name) + "/" + encodeURIComponent(id), { method: "PATCH", body: { status: status } })
    .then(function () { return listRecords(name); });
}
function fetchStats(name, sumFields) {
  var table = TABLES[name];
  var path = "/tables/" + encodeURIComponent(name) + "/stats";
  if (sumFields && sumFields.length) path += "?sum=" + encodeURIComponent(sumFields.join(","));
  return apiFetch(table, path);
}

/* ---------------- rendering ---------------- */
var PANELS = [];
function setStatusText(panel, text, isError) {
  var status = panel.querySelector(".kd-status");
  if (!status) return;
  status.textContent = text || "";
  status.className = "kd-status" + (isError ? " kd-error" : "");
}
function labelFieldFor(targetName) {
  var target = TABLES[targetName];
  if (!target) return "id";
  for (var i = 0; i < target.fields.length; i++) {
    if (target.fields[i].name === "name" && !target.fields[i].private) return "name";
  }
  for (var j = 0; j < target.fields.length; j++) {
    var f = target.fields[j];
    if (!f.private && !f.owner && !f.relation) return f.name;
  }
  return "id";
}
function relationLabel(targetName, id) {
  var rows = RECORDS[targetName] || [];
  var field = labelFieldFor(targetName);
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].id) === String(id)) {
      var value = rows[i][field];
      return value === null || value === undefined || value === "" ? String(id).slice(0, 8) : String(value);
    }
  }
  return String(id).slice(0, 8);
}
function cellText(table, field, row) {
  var value = row[field.name];
  if (value === null || value === undefined || value === "") return field.encrypted ? "Locked" : "\u2014";
  if (field.type === "BOOL") return value ? "Yes" : "No";
  if (field.relation) return relationLabel(field.relation, value);
  if (field.owner) {
    var user = userFor(table);
    return user && String(value) === String(user.id) ? "You" : String(value).slice(0, 8);
  }
  return String(value);
}
function rowMatchesFilter(panel, row) {
  var filter = panel.getAttribute("data-kelik-filter");
  if (!filter) return true;
  var eq = filter.indexOf("=");
  if (eq < 0) return true;
  var field = filter.slice(0, eq).trim();
  var want = filter.slice(eq + 1).trim();
  var actual = field === "status" ? row.status : row[field];
  return String(actual === undefined || actual === null ? "" : actual) === want;
}
function renderTable(panel) {
  var name = panel.getAttribute("data-kelik-table");
  var table = TABLES[name];
  if (!table) return;
  var mount = panel.querySelector(".kd-mount");
  if (!mount) return;
  var q = panelQuery(panel);
  var rows = panel._rows !== undefined ? panel._rows : (RECORDS[name] || []).filter(function (row) { return rowMatchesFilter(panel, row); });
  var tools = panel.querySelector(".kd-tools");
  if (q.searchFields.length && !tools) {
    tools = el("div", "kd-tools");
    var searchWrap = el("div", "kd-field kd-search");
    var searchInput = el("input");
    searchInput.type = "search";
    searchInput.placeholder = "Search\u2026";
    searchInput.setAttribute("aria-label", "Search records");
    searchInput.value = panel._search || "";
    var debounce = null;
    searchInput.addEventListener("input", function () {
      if (debounce) clearTimeout(debounce);
      debounce = setTimeout(function () {
        panel._search = searchInput.value;
        panel._page = 0;
        queryPanel(panel).then(function () { renderTable(panel); }, function (err) { setStatusText(panel, err.message, true); });
      }, 300);
    });
    searchWrap.appendChild(searchInput);
    tools.appendChild(searchWrap);
    mount.parentNode.insertBefore(tools, mount);
  }
  mount.textContent = "";
  var editable = panel.getAttribute("data-kelik-editable") === "true";
  var signedIn = !!userFor(table);
  var canEdit = editable && signedIn;
  var hasStatus = table.submit === "queue" || rows.some(function (r) { return r.status !== undefined; });
  var tableEl = el("table", "kd-table");
  var thead = el("thead");
  var headRow = el("tr");
  table.fields.forEach(function (f) { headRow.appendChild(el("th", null, labelFor(f.name))); });
  q.joins.forEach(function (pair) {
    headRow.appendChild(el("th", null, labelFor(String(pair.table).replace(/s$/, "")) + " " + String(pair.field).toLowerCase()));
  });
  if (hasStatus) headRow.appendChild(el("th", null, "Status"));
  if (canEdit) headRow.appendChild(el("th", null, ""));
  thead.appendChild(headRow);
  tableEl.appendChild(thead);
  var tbody = el("tbody");
  tableEl.appendChild(tbody);
  mount.appendChild(tableEl);
  rows.forEach(function (row) {
    var tr = el("tr");
    table.fields.forEach(function (f) {
      var td = el("td", null, cellText(table, f, row));
      tr.appendChild(td);
    });
    q.joins.forEach(function (pair) {
      var td = el("td");
      var relField = null;
      table.fields.forEach(function (f) { if (f.relation === pair.table) relField = f; });
      var targetId = relField ? row[relField.name] : null;
      var targetRows = RECORDS[pair.table] || [];
      var found = null;
      targetRows.forEach(function (r) { if (String(r.id) === String(targetId)) found = r; });
      td.textContent = found && found[pair.field] !== null && found[pair.field] !== undefined ? String(found[pair.field]) : "\u2014";
      tr.appendChild(td);
    });
    if (hasStatus) {
      var statusTd = el("td");
      statusTd.appendChild(el("span", null, row.status || ""));
      if (canEdit && row.status === "pending") {
        var approve = el("button", "kd-btn kd-small kd-primary", "Approve");
        approve.type = "button";
        approve.addEventListener("click", function () {
          setStatus(name, row.id, "approved").then(function () { return refreshAll(); }).catch(function (err) { setStatusText(panel, err.message, true); });
        });
        var reject = el("button", "kd-btn kd-small kd-danger", "Reject");
        reject.type = "button";
        reject.addEventListener("click", function () {
          setStatus(name, row.id, "rejected").then(function () { return refreshAll(); }).catch(function (err) { setStatusText(panel, err.message, true); });
        });
        statusTd.appendChild(document.createTextNode(" "));
        statusTd.appendChild(approve);
        statusTd.appendChild(document.createTextNode(" "));
        statusTd.appendChild(reject);
      }
      tr.appendChild(statusTd);
    }
    if (canEdit) {
      var actions = el("td", "kd-row-actions");
      var editBtn = el("button", "kd-btn kd-small", "Edit");
      editBtn.type = "button";
      editBtn.addEventListener("click", function () { openEditor(panel, table, row); });
      var delBtn = el("button", "kd-btn kd-small kd-danger", "Delete");
      delBtn.type = "button";
      delBtn.addEventListener("click", function () {
        if (!window.confirm("Delete this record?")) return;
        deleteRecord(name, row.id).then(function () { return refreshAll(); }).catch(function (err) { setStatusText(panel, err.message, true); });
      });
      actions.appendChild(editBtn);
      actions.appendChild(document.createTextNode(" "));
      actions.appendChild(delBtn);
      tr.appendChild(actions);
    }
    tbody.appendChild(tr);
  });
  if (q.pageSize) {
    var total = panel._total || rows.length;
    var pages = Math.max(1, Math.ceil(total / q.pageSize));
    var page = panel._page || 0;
    var pager = el("div", "kd-pager");
    var prev = el("button", "kd-btn kd-small", "Previous");
    prev.type = "button";
    prev.disabled = page <= 0;
    prev.addEventListener("click", function () { panel._page = Math.max(0, page - 1); queryPanel(panel).then(function () { renderTable(panel); }); });
    pager.appendChild(prev);
    pager.appendChild(el("span", "kd-page-note", "Page " + (page + 1) + " of " + pages + " (" + total + " records)"));
    var next = el("button", "kd-btn kd-small", "Next");
    next.type = "button";
    next.disabled = page >= pages - 1;
    next.addEventListener("click", function () { panel._page = Math.min(pages - 1, page + 1); queryPanel(panel).then(function () { renderTable(panel); }); });
    pager.appendChild(next);
    mount.appendChild(pager);
  }
  if (editable) {
    var bar = el("div", "kd-actions");
    var addBtn = el("button", "kd-btn kd-primary", "Add record");
    addBtn.type = "button";
    addBtn.disabled = !canEdit;
    addBtn.addEventListener("click", function () { openEditor(panel, table, null); });
    bar.appendChild(addBtn);
    if (!signedIn) bar.appendChild(el("span", null, "Sign in to add or change records."));
    mount.appendChild(bar);
  }
  setStatusText(panel, rows.length === 0 ? "No records yet." : rows.length + (rows.length === 1 ? " record" : " records"));
}
function fieldInput(table, field, value) {
  var input;
  if (field.relation) {
    input = el("select");
    var empty = el("option", null, "Choose\u2026");
    empty.value = "";
    input.appendChild(empty);
    (RECORDS[field.relation] || []).forEach(function (row) {
      var option = el("option", null, relationLabel(field.relation, row.id));
      option.value = row.id;
      if (String(value) === String(row.id)) option.selected = true;
      input.appendChild(option);
    });
  } else if (field.type === "CHOICE" && field.choices) {
    input = el("select");
    field.choices.forEach(function (choice) {
      var option = el("option", null, choice);
      option.value = choice;
      if (String(value) === choice) option.selected = true;
      input.appendChild(option);
    });
  } else if (field.type === "BOOL") {
    input = el("input");
    input.type = "checkbox";
    input.checked = value === true || value === "true" || value === 1;
  } else {
    input = el("input");
    input.type = field.type === "EMAIL" ? "email" : field.type === "TEL" ? "tel" : field.type === "NUMBER" || field.type === "MONEY" ? "number" : field.type === "DATE" ? "date" : field.type === "PASSWORD" ? "password" : "text";
    if (field.type === "MONEY") input.step = "0.01";
    input.value = value === null || value === undefined ? "" : String(value);
  }
  input.name = field.name;
  input.setAttribute("data-field", field.name);
  if (field.required) input.required = true;
  return input;
}
function openEditor(panel, table, record) {
  var mount = panel.querySelector(".kd-mount");
  if (!mount) return;
  mount.textContent = "";
  var form = el("form", "kd-editor");
  table.fields.forEach(function (f) {
    if (f.owner) return;
    var wrap = el("div", "kd-field");
    wrap.appendChild(el("label", null, labelFor(f.name)));
    wrap.appendChild(fieldInput(table, f, record ? record[f.name] : ""));
    form.appendChild(wrap);
  });
  var save = el("button", "kd-btn kd-primary", record ? "Save changes" : "Add record");
  save.type = "submit";
  form.appendChild(save);
  var cancel = el("button", "kd-btn", "Cancel");
  cancel.type = "button";
  cancel.addEventListener("click", function () { renderTable(panel); });
  form.appendChild(document.createTextNode(" "));
  form.appendChild(cancel);
  form.addEventListener("submit", function (event) {
    event.preventDefault();
    var values = gatherValues(form);
    var job = record ? updateRecord(table.name, record.id, values) : createRecord(table.name, values, "direct");
    job.then(function () { return refreshAll(); }).catch(function (err) { setStatusText(panel, err.message, true); });
  });
  mount.appendChild(form);
}
function gatherValues(form) {
  var values = {};
  form.querySelectorAll("[data-field]").forEach(function (input) {
    values[input.getAttribute("data-field")] = input.type === "checkbox" ? input.checked : input.value;
  });
  return values;
}
function populateRelations(panel) {
  panel.querySelectorAll("select[data-kelik-relation]").forEach(function (select) {
    var target = select.getAttribute("data-kelik-relation");
    var current = select.value;
    select.textContent = "";
    var empty = el("option", null, "Choose\u2026");
    empty.value = "";
    select.appendChild(empty);
    (RECORDS[target] || []).forEach(function (row) {
      var option = el("option", null, relationLabel(target, row.id));
      option.value = row.id;
      select.appendChild(option);
    });
    select.value = current;
  });
}
function wireForm(panel) {
  populateRelations(panel);
  if (panel._wired) return;
  panel._wired = true;
  var form = panel.querySelector("form");
  if (!form) return;
  form.addEventListener("submit", function (event) {
    event.preventDefault();
    var name = panel.getAttribute("data-kelik-table");
    var table = TABLES[name];
    var mode = panel.getAttribute("data-kelik-submit") || "direct";
    if (mode === "direct" && !userFor(table)) {
      setStatusText(panel, "Sign in first \u2014 direct submissions need your sign-in.", true);
      return;
    }
    var values = gatherValues(form);
    setStatusText(panel, "Sending\u2026");
    createRecord(name, values, mode).then(function () {
      form.reset();
      setStatusText(panel, mode === "queue" ? "Sent \u2014 the owner will review it." : "Saved. Thank you!");
      return refreshAll();
    }).catch(function (err) { setStatusText(panel, "Save failed: " + err.message, true); });
  });
}
function renderStats(panel) {
  var name = panel.getAttribute("data-kelik-table");
  var table = TABLES[name];
  if (!table) return;
  var sumAttr = panel.getAttribute("data-kelik-sum") || "";
  var sumFields = sumAttr.split(",").map(function (s) { return s.trim(); }).filter(function (s) { return s !== ""; });
  fetchStats(name, sumFields).then(function (body) {
    panel.querySelectorAll("[data-kelik-stat-value]").forEach(function (node) {
      var key = node.getAttribute("data-kelik-stat-value");
      if (key === "count") node.textContent = String(body.count);
      else if (key === "recent") node.textContent = body.latest ? String(body.latest).slice(0, 10) : "\u2014";
      else if (key.indexOf("sum:") === 0) {
        var fieldName = key.slice(4);
        var field = fieldOf(table, fieldName);
        var value = body.sums ? body.sums[fieldName] : 0;
        node.textContent = field && field.type === "MONEY" ? Number(value || 0).toFixed(2) : String(value === undefined ? 0 : value);
      }
    });
    setStatusText(panel, "");
  }).catch(function (err) {
    setStatusText(panel, err.status === 401 || err.status === 403 ? "Sign in to view these totals." : err.message, true);
  });
}

/* ---------------- sign-in bar ---------------- */
var signInBar = null;
function renderSignIn() {
  if (!PANELS.length) return;
  if (CFG.login && CFG.login !== "api") return;
  var first = PANELS[0];
  if (!first.parentNode) return;
  if (!signInBar) {
    signInBar = el("section", "kd-signin");
    signInBar.setAttribute("aria-label", "Sign in");
    var emailField = el("div", "kd-field");
    emailField.appendChild(el("label", null, "Email"));
    var emailInput = el("input");
    emailInput.type = "email";
    emailInput.autocomplete = "email";
    emailField.appendChild(emailInput);
    var passField = el("div", "kd-field");
    passField.appendChild(el("label", null, "Password"));
    var passInput = el("input");
    passInput.type = "password";
    passInput.autocomplete = "current-password";
    passField.appendChild(passInput);
    var signInBtn = el("button", "kd-btn kd-primary", "Sign in");
    signInBtn.type = "button";
    var signOutBtn = el("button", "kd-btn", "Sign out");
    signOutBtn.type = "button";
    var barStatus = el("span", "kd-status", "");
    var note = el("p", "kd-signin-note", "Your password is checked by your site's own API and never leaves this browser except to that API. ENCRYPTED fields are unlocked with the same password in this browser only.");
    signInBar.appendChild(emailField);
    signInBar.appendChild(passField);
    signInBar.appendChild(signInBtn);
    signInBar.appendChild(signOutBtn);
    signInBar.appendChild(barStatus);
    signInBar.appendChild(note);
    signInBtn.addEventListener("click", function () {
      barStatus.textContent = "Signing in\u2026";
      signIn(emailInput.value.trim(), passInput.value).then(function () {
        barStatus.textContent = "";
        renderSignIn();
      }).catch(function (err) {
        barStatus.textContent = err.message;
        barStatus.className = "kd-status kd-error";
      });
    });
    signOutBtn.addEventListener("click", function () { signOut().then(function () { renderSignIn(); }); });
    signInBar._email = emailInput;
    signInBar._pass = passInput;
    signInBar._in = signInBtn;
    signInBar._out = signOutBtn;
    signInBar._status = barStatus;
    if (first.classList && first.classList.contains("kelik-data-panel")) first.insertBefore(signInBar, first.firstChild);
    else first.parentNode.insertBefore(signInBar, first);
  }
  var user = anyUser();
  signInBar._in.style.display = user ? "none" : "";
  signInBar._out.style.display = user ? "" : "none";
  signInBar._email.disabled = !!user;
  signInBar._pass.disabled = !!user;
  if (user && !signInBar._status.textContent) signInBar._status.textContent = "Signed in as " + user.email + " (" + user.role + ")";
  if (!user && signInBar._status.textContent.indexOf("Signed in") === 0) signInBar._status.textContent = "";
}

function refreshAll() {
  var jobs = Object.keys(TABLES).map(function (name) {
    return listRecords(name).then(function () {
      // A successful load clears any stale sign-in error a form
      // panel picked up while signed out.
      PANELS.forEach(function (p) {
        if (p.getAttribute("data-kelik-table") === name && p.getAttribute("data-kelik-view") === "form") {
          var status = p.querySelector(".kd-status");
          if (status && status.className.indexOf("kd-error") !== -1) setStatusText(p, "");
        }
      });
    }).catch(function (err) {
      PANELS.forEach(function (p) {
        if (p.getAttribute("data-kelik-table") === name) setStatusText(p, err.message, true);
      });
    });
  });
  return Promise.all(jobs).then(function () {
    var queries = [];
    PANELS.forEach(function (panel) {
      if (panel.getAttribute("data-kelik-view") === "table") {
        queries.push(queryPanel(panel).catch(function (err) { setStatusText(panel, err.message, true); }));
      }
    });
    return Promise.all(queries);
  }).then(function () { renderAll(); });
}
function renderAll() {
  renderSignIn();
  PANELS.forEach(function (panel) {
    var view = panel.getAttribute("data-kelik-view");
    if (view === "table") renderTable(panel);
    else if (view === "stats") renderStats(panel);
    else wireForm(panel);
  });
}

/* ---------------- boot ---------------- */
PANELS = Array.prototype.slice.call(document.querySelectorAll("[data-kelik-table]")).filter(function (p) {
  return !!TABLES[p.getAttribute("data-kelik-table")];
});
var ready = refreshAll().then(function () { return state(); });
window.KelikSql = {
  ready: ready,
  signIn: signIn,
  signOut: signOut,
  state: state,
  getRecords: function (name) { return RECORDS[name] || []; },
  listRecords: listRecords,
  createRecord: createRecord,
  updateRecord: updateRecord,
  deleteRecord: deleteRecord,
  setStatus: setStatus,
  stats: fetchStats,
  refresh: refreshAll,
  importSealKey: function (privateKey) {
    sealPrivate = String(privateKey || "").trim();
    try { localStorage.setItem("kelik-sql-sealkey", sealPrivate); } catch (e) {}
    return refreshAll().then(function () { return state(); });
  },
};
})();`;var ra="https://api.web3forms.com/submit",oc="Thank you! Your message has been received.",lc="Sorry \u2014 your message could not be sent. Please try again or contact us directly.";var tr="botcheck";function er(t,e){let n=w(t.props??[],e);return n&&typeof n.value=="string"?n.value:null}function cc(t){if(t===null)return null;let e=t.trim();return e===""||/^(replace|your_|placeholder|changeme)/i.test(e)?null:e}function dc(t){let e=t.trim();if(e.toLowerCase()==="web3forms")return{endpoint:ra,web3forms:!0};try{let n=new URL(e);return n.protocol==="https:"||n.protocol==="http:"&&["localhost","127.0.0.1","[::1]"].includes(n.hostname)?{endpoint:e,web3forms:!1}:null}catch{return null}}function nr(t){let e=er(t,"ACTION")?.trim()??null,n=e!==null&&e.toLowerCase()==="web3forms",r=e===null?null:n?ra:e,i=cc(er(t,"KEY")),a=[];se(t.children,u=>{if(u.kind!=="Input")return;let f=w(u.props,"NAME"),h=w(u.props,"SEND");a.push({name:f!==void 0&&typeof f.value=="string"?f.value:"field",send:h!==void 0&&typeof h.value=="string"?h.value.split(",").map(b=>b.trim()).filter(b=>b!==""):[]})});let s=[],o=new Set;for(let u of t.props??[]){if(u.name!=="DESTINATION")continue;let f=typeof u.arg=="string"?u.arg:"";if(!/^[a-z][a-z0-9-]*$/.test(f)||f==="action"||o.has(f))continue;let h=dc(typeof u.value=="string"?u.value:"");h!==null&&(o.add(f),s.push({name:f,endpoint:h.endpoint,web3forms:h.web3forms,fields:a.filter(b=>b.send.includes(f)).map(b=>b.name)}))}let l=s.length>0||a.some(u=>u.send.length>0);l&&r!==null&&s.push({name:"action",endpoint:r,web3forms:n,fields:a.filter(u=>u.send.includes("action")).map(u=>u.name)});let d=n||s.some(u=>u.web3forms)?i:null,p=s.length>0&&s.every(u=>!u.web3forms||d!==null)&&(r===null||!n||d!==null);return{endpoint:r,web3forms:n,key:d,subject:er(t,"SUBJECT"),success:er(t,"SUCCESS")??oc,error:er(t,"ERROR")??lc,configured:l?p:r!==null&&(!n||d!==null),destinations:s,taintMode:l}}function ia(t){let e=[];return se(t.page?.body?.children??[],n=>{n.kind==="Form"&&e.push({node:n,config:nr(n)})}),e}function oi(t){let e=ia(t);if(e.length===0)return;let n=new Set,r=[];for(let{config:i}of e){let a=new Set;i.endpoint!==null&&a.add(i.endpoint);for(let s of i.destinations)a.add(s.endpoint);for(let s of a)try{n.add(new URL(s).host)}catch{}for(let s of i.destinations){let o="";try{o=new URL(s.endpoint).host}catch{}r.push({name:s.name,host:o,fields:[...s.fields]})}}return r.sort((i,a)=>i.name===a.name?i.host.localeCompare(a.host):i.name.localeCompare(a.name)),{count:e.length,hosts:[...n].sort(),configured:e.filter(i=>i.config.configured).length,honeypot:tr,...r.length>0?{destinations:r}:{}}}function sa(t){return!t.taintMode||t.destinations.length===0?null:JSON.stringify(t.destinations.map(e=>({n:e.name,u:e.endpoint,f:e.fields,...e.web3forms?{w:1}:{}})))}var aa=`document.querySelectorAll('.kelik-form').forEach(function(f){var st=f.querySelector('.kelik-form-status');function say(msg,ok){if(st){st.textContent=msg;st.setAttribute('data-kelik-state',ok?'ok':'error')}}f.addEventListener('submit',function(e){e.preventDefault();var hp=f.querySelector('[name="botcheck"]');if(hp&&hp.checked){f.reset();say(f.getAttribute('data-success')||'',true);return}var ep=f.getAttribute('data-endpoint');if(!ep||f.getAttribute('data-configured')!=='1'){say('This form is not connected to an inbox yet, so your message was not sent.',false);return}var btn=f.querySelector('button[type="submit"]');if(btn)btn.disabled=true;say('Sending\\u2026',true);var data={};new FormData(f).forEach(function(v,k){if(k!=='botcheck')data[k]=v});var key=f.getAttribute('data-key');if(key)data.access_key=key;var subj=f.getAttribute('data-subject');if(subj)data.subject=subj;fetch(ep,{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(data)}).then(function(r){return r.text().then(function(t){var j=null;try{j=JSON.parse(t)}catch(x){}return{ok:r.ok,j:j}})}).then(function(res){if(btn)btn.disabled=false;if(res.ok&&(!res.j||res.j.success!==false)){say(f.getAttribute('data-success')||'',true);f.reset()}else{say(f.getAttribute('data-error')||'',false)}}).catch(function(){if(btn)btn.disabled=false;say(f.getAttribute('data-error')||'',false)});})});`,oa=`document.querySelectorAll('.kelik-form').forEach(function(f){var st=f.querySelector('.kelik-form-status');function say(msg,ok){if(st){st.textContent=msg;st.setAttribute('data-kelik-state',ok?'ok':'error')}}f.addEventListener('submit',function(e){e.preventDefault();var hp=f.querySelector('[name="botcheck"]');if(hp&&hp.checked){f.reset();say(f.getAttribute('data-success')||'',true);return}var ep=f.getAttribute('data-endpoint');var dsts=null;try{dsts=JSON.parse(f.getAttribute('data-destinations')||'null')}catch(x){}if(f.getAttribute('data-configured')!=='1'||(!ep&&!(dsts&&dsts.length))){say('This form is not connected to an inbox yet, so your message was not sent.',false);return}var btn=f.querySelector('button[type="submit"]');if(btn)btn.disabled=true;say('Sending\\u2026',true);var all={};new FormData(f).forEach(function(v,k){if(k!=='botcheck')all[k]=v});var key=f.getAttribute('data-key');var subj=f.getAttribute('data-subject');function send(u,data){return fetch(u,{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(data)}).then(function(r){return r.text().then(function(t){var j=null;try{j=JSON.parse(t)}catch(x){}return r.ok&&(!j||j.success!==false)})})}var jobs;if(dsts&&dsts.length){jobs=dsts.map(function(d){var data={};(d.f||[]).forEach(function(k){if(k in all)data[k]=all[k]});if(d.w){if(key)data.access_key=key;if(subj)data.subject=subj}return send(d.u,data)})}else{var data={};for(var k in all)data[k]=all[k];if(key)data.access_key=key;if(subj)data.subject=subj;jobs=[send(ep,data)]}Promise.all(jobs).then(function(oks){if(btn)btn.disabled=false;if(oks.every(function(o){return o})){say(f.getAttribute('data-success')||'',true);f.reset()}else{say(f.getAttribute('data-error')||'',false)}}).catch(function(){if(btn)btn.disabled=false;say(f.getAttribute('data-error')||'',false)});})});`;function la(t){return ia(t).some(({config:e})=>e.taintMode)}function rr(t){let e=t.page?.head?w(t.page.head.props,"ANALYTICS"):void 0;if(!e||typeof e.value!="string")return null;let n=e.value.trim();return/^G-[A-Z0-9]{4,}$/i.test(n)?n:null}function It(t){return t.replace(/&/g,"&amp;").replace(/"/g,"&quot;").replace(/</g,"&lt;").replace(/>/g,"&gt;")}function li(t,e,n){let r=t.page?.head;if(!r)return"";let i=w(r.props,"CANONICAL");if(!i||typeof i.value!="string")return"";let a=i.value.trim();if(!/^https:\/\/[^\s"<>]+$/i.test(a))return"";let s=w(r.props,"OGIMAGE"),o=s&&typeof s.value=="string"&&/^https:\/\/[^\s"<>]+$/i.test(s.value.trim())?s.value.trim():null,l=`<link rel="canonical" href="${It(a)}">`;return l+='<meta property="og:type" content="website">',l+=`<meta property="og:url" content="${It(a)}">`,l+=`<meta property="og:title" content="${It(e)}">`,n&&(l+=`<meta property="og:description" content="${It(n)}">`),o&&(l+=`<meta property="og:image" content="${It(o)}">`),l+=`<meta name="twitter:card" content="${o?"summary_large_image":"summary"}">`,l+=`<meta name="twitter:title" content="${It(e)}">`,n&&(l+=`<meta name="twitter:description" content="${It(n)}">`),o&&(l+=`<meta name="twitter:image" content="${It(o)}">`),l}function ci(t){return`<script async src="https://www.googletagmanager.com/gtag/js?id=${t}"><\/script><script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','${t}');<\/script>`}function ir(t){let e=t.page?.business;if(!e)return null;let n=u=>{let f=w(e.props,u);return f&&typeof f.value=="string"&&f.value.trim()!==""?f.value.trim():void 0},r=n("NAME");if(r===void 0)return null;let i=n("TYPE")??"LocalBusiness",a={"@context":"https://schema.org","@type":i,name:r},s=n("PHONE");s&&(a.telephone=s);let o=n("EMAIL");o&&(a.email=o);let l=n("URL");l&&(a.url=l);let c=n("PRICE");c&&(a.priceRange=c);let d=n("AREA");d&&(a.areaServed=d.split(",").map(u=>u.trim()).filter(u=>u!==""));let p=n("HOURS");if(p){let u=p.split(",").map(f=>f.trim()).filter(f=>f!=="");a.openingHours=u.length===1?u[0]:u}return{json:ge(a).replace(/</g,"\\u003c"),type:i,name:r}}function di(t){let e={},n=rr(t);n&&(e.analytics=n);let r=ir(t);return r&&(e.business={type:r.type,name:r.name}),e.analytics!==void 0||e.business!==void 0?e:void 0}function pc(t){if(t.variants.length===0)return t.bytes;let e=[...t.variants].sort((r,i)=>r.width-i.width),n=null;for(let r of e)r.width<=960&&(n=r);return n?n.bytes:e[0].bytes}function pi(t,e){let n=0;for(let r of e){let i=t.assets[r];i&&(n+=pc(i))}return n}function ji(t){if(t.variants.length===0)return"";let e=new Map;for(let n of t.variants){let r=e.get(n.width);r?n.format==="webp"&&r.format!=="webp"&&e.set(n.width,n):e.set(n.width,n)}return[...e.values()].sort((n,r)=>n.width-r.width).map(n=>`${n.src} ${n.width}w`).join(", ")}function Wi(){return"(max-width: 760px) 100vw, (max-width: 1200px) 80vw, 1140px"}var uc="document.documentElement.classList.add('k-js');function kq(s,r){return (r||document).querySelector(s)}function kqa(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))}function kReduced(){return window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches}function kPad(n){return (n<10?'0':'')+n}",fc="function kSetExpanded(id,open){kqa('[data-kelik-onclick]').forEach(function(b){var a=b.getAttribute('data-kelik-onclick')||'';var c=a.indexOf(':');if(c<0)return;var v=a.slice(0,c),t=a.slice(c+1);if(t===id&&(v==='TOGGLE'||v==='SHOW'||v==='HIDE'))b.setAttribute('aria-expanded',open?'true':'false')})}function kToggle(id,mode){var el=document.getElementById(id);if(!el)return;var open=mode==='SHOW'?true:mode==='HIDE'?false:el.hasAttribute('hidden');if(open)el.removeAttribute('hidden');else el.setAttribute('hidden','');kSetExpanded(id,open)}",hc="var kLastFocus=null;function kOpenModal(id,opener){var d=document.getElementById(id);if(!d)return;kLastFocus=opener||document.activeElement;if(typeof d.showModal==='function'){if(!d.open)d.showModal()}else{d.setAttribute('open','');d.classList.add('k-dialog-fallback');var f=d.querySelector('button,[href],input,select,textarea');if(f)f.focus()}}function kCloseModal(id){var d=document.getElementById(id);if(!d)return;if(typeof d.close==='function'&&d.open)d.close();else{d.removeAttribute('open');d.classList.remove('k-dialog-fallback')}if(kLastFocus&&kLastFocus.focus)kLastFocus.focus()}kqa('dialog[data-kelik-modal]').forEach(function(d){d.addEventListener('click',function(e){if(e.target===d)kCloseModal(d.id)});d.addEventListener('close',function(){if(kLastFocus&&kLastFocus.focus)kLastFocus.focus()})});",mc="var kLive=null;function kAnnounce(msg){if(!kLive){kLive=document.createElement('p');kLive.className='k-sr';kLive.setAttribute('role','status');kLive.setAttribute('aria-live','polite');document.body.appendChild(kLive)}kLive.textContent=msg}function kCopy(text,btn){function done(){kAnnounce('Copied');if(btn){var old=btn.textContent;btn.textContent='Copied';setTimeout(function(){btn.textContent=old},1600)}}if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(text).then(done,function(){kCopyFallback(text);done()})}else{kCopyFallback(text);done()}}function kCopyFallback(text){var ta=document.createElement('textarea');ta.value=text;ta.setAttribute('readonly','');ta.style.position='absolute';ta.style.left='-9999px';document.body.appendChild(ta);ta.select();try{document.execCommand('copy')}catch(e){}document.body.removeChild(ta)}function kShare(title,btn){var data={title:title||document.title,url:location.href};if(navigator.share){navigator.share(data).catch(function(){})}else kCopy(location.href,btn)}",gc="document.addEventListener('click',function(e){var t=e.target;var el=t&&t.closest?t.closest('[data-kelik-onclick]'):null;if(!el)return;var a=el.getAttribute('data-kelik-onclick')||'';var c=a.indexOf(':');var v=c<0?a:a.slice(0,c);var arg=c<0?'':a.slice(c+1);if(v==='TOGGLE'||v==='SHOW'||v==='HIDE')kToggle(arg,v);else if(v==='OPEN')kOpenModal(arg,el);else if(v==='CLOSE')kCloseModal(arg);else if(v==='COPY')kCopy(arg,el);else if(v==='SHARE')kShare(arg,el)});",bc=`kqa('[data-kelik-tabs]').forEach(function(root){var tabs=kqa('[role="tab"]',root);var panels=kqa('[role="tabpanel"]',root);function select(i,focus){tabs.forEach(function(t,j){var on=j===i;t.setAttribute('aria-selected',on?'true':'false');t.tabIndex=on?0:-1;if(panels[j]){if(on)panels[j].removeAttribute('hidden');else panels[j].setAttribute('hidden','')}});if(focus&&tabs[i])tabs[i].focus()}tabs.forEach(function(t,i){t.addEventListener('click',function(){select(i,false)});t.addEventListener('keydown',function(e){var n=tabs.length;if(e.key==='ArrowRight'){e.preventDefault();select((i+1)%n,true)}else if(e.key==='ArrowLeft'){e.preventDefault();select((i-1+n)%n,true)}else if(e.key==='Home'){e.preventDefault();select(0,true)}else if(e.key==='End'){e.preventDefault();select(n-1,true)}})});var start=0;tabs.forEach(function(t,i){if(t.getAttribute('aria-selected')==='true')start=i});select(start,false)});`,yc="kqa('[data-kelik-acc]').forEach(function(root){var multi=root.getAttribute('data-multi')==='1';var heads=kqa('[data-kelik-acc-head]',root);heads.forEach(function(h){h.addEventListener('click',function(){var panel=document.getElementById(h.getAttribute('aria-controls')||'');if(!panel)return;var open=h.getAttribute('aria-expanded')==='true';if(!multi&&!open){heads.forEach(function(o){if(o!==h){o.setAttribute('aria-expanded','false');var p=document.getElementById(o.getAttribute('aria-controls')||'');if(p)p.setAttribute('hidden','')}})}h.setAttribute('aria-expanded',open?'false':'true');if(open)panel.setAttribute('hidden','');else panel.removeAttribute('hidden')})})});",vc="var kRevealEls=kqa('[data-reveal]');if(kReduced()||!('IntersectionObserver' in window)){kRevealEls.forEach(function(el){el.classList.add('k-in')})}else{var kIO=new IntersectionObserver(function(entries){entries.forEach(function(en){if(en.isIntersecting){en.target.classList.add('k-in');kIO.unobserve(en.target)}})},{threshold:0.12});kRevealEls.forEach(function(el){kIO.observe(el)})}",xc="function kTickCountdown(){kqa('[data-countdown]').forEach(function(el){var target=el.getAttribute('data-countdown')||'';var ms=Date.parse(target.replace(' ','T'));if(isNaN(ms))return;var diff=ms-Date.now();var label=el.getAttribute('data-label')||'';var done=el.getAttribute('data-done')||'Countdown finished';if(diff<=0){el.textContent=(label?label+' ':'')+done;el.setAttribute('aria-label',done);return}var s=Math.floor(diff/1000);var d=Math.floor(s/86400);var h=Math.floor((s%86400)/3600);var m=Math.floor((s%3600)/60);var sec=s%60;var txt=(d>0?d+'d ':'')+kPad(h)+'h '+kPad(m)+'m '+kPad(sec)+'s';el.textContent=(label?label+' ':'')+txt;var aria=[];if(d>0)aria.push(d+(d===1?' day':' days'));if(h>0)aria.push(h+(h===1?' hour':' hours'));aria.push(m+(m===1?' minute':' minutes'));el.setAttribute('aria-label',aria.join(', ')+' remaining')})}kTickCountdown();setInterval(kTickCountdown,1000);",kc="function kParseHours(raw){var week=[[],[],[],[],[],[],[]];var days={su:0,mo:1,tu:2,we:3,th:4,fr:5,sa:6};var segs=raw.split(';');for(var i=0;i<segs.length;i++){var seg=segs[i].trim();if(!seg)continue;var m=/^([A-Za-z,-]+)\\s+(.+)$/.exec(seg);if(!m)return null;var ds=[];var parts=m[1].split(',');for(var j=0;j<parts.length;j++){var p=parts[j].trim().toLowerCase();var r=/^([a-z]{2})-([a-z]{2})$/.exec(p);if(r){var f=days[r[1]],t=days[r[2]];if(f===undefined||t===undefined)return null;var d=f;for(var k=0;k<7;k++){ds.push(d);if(d===t)break;d=(d+1)%7}}else{if(days[p]===undefined)return null;ds.push(days[p])}}var rest=m[2].trim();if(/^closed$/i.test(rest))continue;var ranges=rest.split(',');for(var q=0;q<ranges.length;q++){var rm=/(\\d{1,2}):(\\d{2})-(\\d{1,2}):(\\d{2})/.exec(ranges[q].trim());if(!rm)return null;var open=Number(rm[1])*60+Number(rm[2]);var close=Number(rm[3])*60+Number(rm[4]);if(close<=open)close+=1440;for(var x=0;x<ds.length;x++)week[ds[x]].push([open,close])}}for(var y=0;y<7;y++)week[y].sort(function(a,b){return a[0]-b[0]});return week}function kMinLabel(mins){var m=((mins%1440)+1440)%1440;return kPad(Math.floor(m/60))+':'+kPad(m%60)}function kTickHours(){kqa('[data-hours]').forEach(function(el){var raw=el.getAttribute('data-hours')||'';var week=kParseHours(raw);if(!week)return;var now=new Date();var day=now.getDay();var mins=now.getHours()*60+now.getMinutes();var open=false,closes='',next='';var yest=week[(day+6)%7];for(var i=0;i<yest.length;i++){if(yest[i][1]>1440&&mins<yest[i][1]-1440){open=true;closes=kMinLabel(yest[i][1])}}if(!open){var today=week[day];for(var j=0;j<today.length;j++){if(mins>=today[j][0]&&mins<today[j][1]){open=true;closes=kMinLabel(today[j][1])}}}if(!open){var names=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];outer:for(var ahead=0;ahead<8;ahead++){var d=(day+ahead)%7;for(var q=0;q<week[d].length;q++){if(ahead*1440+week[d][q][0]-mins>0){next=(ahead===0?'today':ahead===1?'tomorrow':names[d])+' '+kMinLabel(week[d][q][0]);break outer}}}}var tpl=open?(el.getAttribute('data-open')||'Open now'):(el.getAttribute('data-closed')||'Closed');el.textContent=tpl.replace(/\\{next\\}/g,next).replace(/\\{closes\\}/g,closes).replace(/\\{hours\\}/g,raw).replace(/\\s+/g,' ').trim();el.classList.toggle('k-open',open);el.classList.toggle('k-closed',!open)})}kTickHours();setInterval(kTickHours,60000);",Sc="function kShowIfValue(form,slug){var els=kqa('[data-kelik-field]',form);for(var i=0;i<els.length;i++){if(els[i].getAttribute('data-kelik-field')===slug){var el=els[i];if(el.type==='checkbox')return el.checked?'true':'';return el.value||''}}return ''}function kShowIfMatch(cond,val){var v=(val||'').trim();if(cond.op==='EQUALS')return v.toLowerCase()===cond.value.trim().toLowerCase();if(cond.op==='NOTEQUALS')return v.toLowerCase()!==cond.value.trim().toLowerCase();if(cond.op==='EMPTY')return v==='';return v!==''}function kApplyShowIf(form){kqa('[data-showif]',form).forEach(function(el){var cond;try{cond=JSON.parse(el.getAttribute('data-showif')||'{}')}catch(e){return}var show=kShowIfMatch(cond,kShowIfValue(form,cond.field));if(show)el.removeAttribute('hidden');else el.setAttribute('hidden','');kqa('input,select,textarea',el).forEach(function(f){f.disabled=!show});if(el.matches&&el.matches('input,select,textarea'))el.disabled=!show})}kqa('form').forEach(function(form){if(!kq('[data-showif]',form))return;kApplyShowIf(form);form.addEventListener('input',function(){kApplyShowIf(form)});form.addEventListener('change',function(){kApplyShowIf(form)})});";function ca(t){let e=t.clicks.length>0;if(!e&&!t.hasTabs&&!t.hasAccordion&&!t.hasReveal&&!t.hasCountdown&&!t.hasOpenHours&&!t.hasShowIf)return"";let n=uc;return(t.hasToggle||t.hasModal)&&(n+=fc),t.hasModal&&(n+=hc),(t.hasCopy||t.hasShare)&&(n+=mc),e&&(n+=gc),t.hasTabs&&(n+=bc),t.hasAccordion&&(n+=yc),t.hasReveal&&(n+=vc),t.hasCountdown&&(n+=xc),t.hasOpenHours&&(n+=kc),t.hasShowIf&&(n+=Sc),n}var da=["html{-webkit-tap-highlight-color:transparent}",":focus:not(:focus-visible){outline:none}",".k-skip{position:absolute;left:-9999px;top:0;background:#111;color:#fff;padding:10px 16px;z-index:200;border-radius:0 0 8px 0}",".k-skip:focus{left:0}",":focus-visible{outline:3px solid #1B5FD9;outline-offset:2px}",".k-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}"].join(""),pa=["[data-kelik-tabs] .k-tablist{display:flex;gap:4px;flex-wrap:wrap;border-bottom:2px solid rgba(127,127,127,0.35)}","[data-kelik-tabs] [role=tab]{background:none;border:0;border-bottom:3px solid transparent;padding:10px 16px;font:inherit;cursor:pointer;color:inherit;min-height:44px}","[data-kelik-tabs] [role=tab][aria-selected=true]{border-bottom-color:#1B5FD9;font-weight:700}","[data-kelik-tabs] [role=tabpanel]{padding:16px 4px}","[data-kelik-acc] .k-acc-item{border-bottom:1px solid rgba(127,127,127,0.35)}","[data-kelik-acc] [data-kelik-acc-head]{display:flex;justify-content:space-between;align-items:center;width:100%;background:none;border:0;padding:14px 4px;font:inherit;font-weight:700;cursor:pointer;color:inherit;text-align:left;min-height:44px}","[data-kelik-acc] [data-kelik-acc-head]::after{content:'+';font-weight:700;margin-left:12px}","[data-kelik-acc] [data-kelik-acc-head][aria-expanded=true]::after{content:'\u2212'}","[data-kelik-acc] .k-acc-panel{padding:4px 4px 16px}","dialog[data-kelik-modal]{border:0;border-radius:16px;padding:24px;max-width:min(560px,92vw);width:100%;box-shadow:0 24px 64px rgba(0,0,0,0.35)}","dialog[data-kelik-modal]::backdrop{background:rgba(0,0,0,0.5)}","dialog[data-kelik-modal].k-dialog-fallback{position:fixed;inset:0;margin:auto;height:fit-content;z-index:300}",".k-modal-close{margin-top:16px}",".k-js [data-reveal]{opacity:0;transition:opacity .6s ease,transform .6s ease}",".k-js [data-reveal=slide]{transform:translateY(24px)}",".k-js [data-reveal=zoom]{transform:scale(.96)}",".k-js [data-reveal].k-in{opacity:1;transform:none}","[data-countdown]{font-variant-numeric:tabular-nums}",".k-hours-badge{display:inline-block;padding:6px 12px;border-radius:999px;font-weight:700}",".k-hours-badge.k-open{background:#e6f4ea;color:#137333}",".k-hours-badge.k-closed{background:#fce8e6;color:#a50e0e}","@media (prefers-reduced-motion: reduce){.k-js [data-reveal]{opacity:1;transform:none;transition:none}}"].join("");var Ec="function kFxSeed(n){var s=n>>>0||1;return function(){s=(s*1664525+1013904223)>>>0;return s/4294967296}}function kFxRgba(hex,a){var m=/^#([0-9a-fA-F]{3,8})$/.exec(hex||'');if(!m)return 'rgba(110,155,255,'+a+')';var h=m[1];if(h.length===3||h.length===4)h=h.split('').map(function(c){return c+c}).join('');var r=parseInt(h.slice(0,2),16),g=parseInt(h.slice(2,4),16),b=parseInt(h.slice(4,6),16);return 'rgba('+r+','+g+','+b+','+a+')'}function kFxParticles(cv,idx){var cfg;try{cfg=JSON.parse(cv.getAttribute('data-fx-particles')||'{}')}catch(e){cfg={}}var total=Math.max(1,cfg.n||90);var speed=cfg.s||0.7;var linked=!!cfg.l;var dot=kFxRgba(cfg.c,0.55);var line=kFxRgba(cfg.c,0.16);var cx=cv.getContext('2d');if(!cx)return;var W=0,H=0,DPR=1,parts=[],active=total,visible=true,ema=16,slowFrames=0,lastT=0;function build(){var rnd=kFxSeed(1234567+idx*7919+total*131);parts=[];for(var i=0;i<total;i++){var ang=rnd()*6.2832;var sp=(0.25+rnd()*0.75)*speed;parts.push({x:rnd(),y:rnd(),vx:Math.cos(ang)*sp,vy:Math.sin(ang)*sp,r:1.1+rnd()*1.4})}}function resize(){var rect=cv.getBoundingClientRect();DPR=Math.min(2,window.devicePixelRatio||1);W=Math.max(1,Math.round(rect.width));H=Math.max(1,Math.round(rect.height));cv.width=Math.round(W*DPR);cv.height=Math.round(H*DPR);var scale=Math.max(0.35,Math.min(1,W/900));active=Math.max(8,Math.round(total*scale))}function frame(t){if(!visible){lastT=0;requestAnimationFrame(frame);return}if(lastT){var dt=t-lastT;ema=ema*0.92+dt*0.08;if(ema>26){slowFrames++;if(slowFrames>50&&active>12){active=Math.max(12,Math.round(active*0.8));slowFrames=0}}else if(ema<17&&slowFrames>0){slowFrames--}}lastT=t;var step=Math.min(3,Math.max(0.2,(t-(frame.p||t))/16.7));frame.p=t;cx.setTransform(DPR,0,0,DPR,0,0);cx.clearRect(0,0,W,H);cx.fillStyle=dot;for(var i=0;i<active;i++){var p=parts[i];p.x+=p.vx*step/W;p.y+=p.vy*step/H;if(p.x<0)p.x+=1;if(p.x>1)p.x-=1;if(p.y<0)p.y+=1;if(p.y>1)p.y-=1;cx.beginPath();cx.arc(p.x*W,p.y*H,p.r,0,6.2832);cx.fill()}if(linked){cx.strokeStyle=line;cx.lineWidth=1;var maxD=110;for(var a=0;a<active;a++){for(var b=a+1;b<active;b++){var dx=(parts[a].x-parts[b].x)*W,dy=(parts[a].y-parts[b].y)*H;var d2=dx*dx+dy*dy;if(d2<maxD*maxD){cx.beginPath();cx.moveTo(parts[a].x*W,parts[a].y*H);cx.lineTo(parts[b].x*W,parts[b].y*H);cx.stroke()}}}}requestAnimationFrame(frame)}build();resize();if('ResizeObserver' in window){new ResizeObserver(resize).observe(cv)}else{window.addEventListener('resize',resize)}if('IntersectionObserver' in window){new IntersectionObserver(function(es){es.forEach(function(en){visible=en.isIntersecting})}).observe(cv)}requestAnimationFrame(frame)}document.querySelectorAll('canvas[data-fx-particles]').forEach(function(cv,i){kFxParticles(cv,i)});",wc="var kFxHosts=[];document.querySelectorAll('[data-kelik-parallax]').forEach(function(host){var layer=host.querySelector('.k-fx-layer');if(layer)kFxHosts.push({host:host,layer:layer,depth:parseFloat(host.getAttribute('data-kelik-parallax'))||0})});var kFxTick=false;function kFxParallax(){kFxTick=false;var vh=window.innerHeight||800;kFxHosts.forEach(function(h){var r=h.host.getBoundingClientRect();if(r.bottom<-80||r.top>vh+80)return;var centre=r.top+r.height/2-vh/2;var maxOff=r.height*0.12;var off=Math.max(-maxOff,Math.min(maxOff,centre*h.depth*0.4));h.layer.style.transform='translate3d(0,'+off.toFixed(1)+'px,0)'})}function kFxQueue(){if(!kFxTick){kFxTick=true;requestAnimationFrame(kFxParallax)}}window.addEventListener('scroll',kFxQueue,{passive:true});window.addEventListener('resize',kFxQueue);kFxParallax();";function ua(t){if(!t.hasParticles&&!t.hasParallax)return"";let e="if(!(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches)){";return t.hasParticles&&(e+=Ec),t.hasParallax&&(e+=wc),e+="}",e}var fa=[".k-fx-host{position:relative;overflow:hidden}",".k-fx-canvas{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}",".k-fx-grad{position:absolute;inset:0;pointer-events:none;background-size:220% 220%;animation:k-fx-grad 14s ease-in-out infinite alternate}","@keyframes k-fx-grad{from{background-position:0% 40%}to{background-position:100% 60%}}",".k-fx-layer{will-change:transform}",".k-fx-host>.wrap{position:relative}","[data-kelik-parallax] .k-fx-grad{inset:-12% 0}","[data-kelik-parallax] .k-bg{top:-12%;height:124%}","[data-kelik-parallax] .k-fx-canvas{top:-12%;height:124%}","@media (prefers-reduced-motion: reduce){.k-fx-grad{animation:none}.k-fx-canvas{display:none}}"].join("");var Tc={BACKGROUND:"background",COLOR:"color",FONT:"font-family",SIZE:"font-size",RADIUS:"border-radius",PADDING:"padding",MARGIN:"margin",MARGINTOP:"margin-top",MARGINBOTTOM:"margin-bottom",MARGINLEFT:"margin-left",MARGINRIGHT:"margin-right",WIDTH:"width",HEIGHT:"height",ALIGN:"text-align",WEIGHT:"font-weight",BORDER:"border",BORDERLEFT:"border-left",BORDERRIGHT:"border-right",BORDERTOP:"border-top",BORDERBOTTOM:"border-bottom",DISPLAY:"display",GAP:"gap",LINEHEIGHT:"line-height",LETTERSPACING:"letter-spacing",TRANSFORM:"text-transform",MINHEIGHT:"min-height",MINWIDTH:"min-width",FONTSTYLE:"font-style",OVERFLOW:"overflow",BGSIZE:"background-size",BGPOSITION:"background-position"};function ha(t){return/^-?[0-9.]+px\s+-?[0-9.]+px\s+[0-9.]+px(\s+-?[0-9.]+px)?\s+(rgba?\([0-9.,\s]+\)|#[0-9a-fA-F]{3,8}|[a-zA-Z]+)$/.test(t.trim())}function _i(t,e={}){let n=[],r=(i,a)=>{n.push([i,a])};for(let i of t){let a=i.name.toUpperCase();if(typeof i.value!="string")continue;let s=Z(i.value);if(!s||!re(s)||e.global&&a==="WIDTH")continue;if(a==="SHADOW"){let l=ma[s.toLowerCase()];l?r("box-shadow",l):ha(s)&&r("box-shadow",s);continue}if(a==="STICKY"){e.selector==="HEADER"&&s.toLowerCase()==="true"&&(r("position","sticky"),r("top","0"),r("z-index","50"));continue}if(a==="BLUR"){/^[0-9.]+px$/.test(s)&&(r("backdrop-filter",`blur(${s})`),r("-webkit-backdrop-filter",`blur(${s})`));continue}if(a==="STROKE"){/^[0-9.]+px\s+(#[0-9a-fA-F]{3,8}|rgba?\([0-9.,\s]+\)|[a-zA-Z]+)$/.test(s)&&(r("-webkit-text-stroke",s),r("color","transparent"));continue}if(a==="UNDERLINE"){r("text-decoration",s.toLowerCase()==="false"?"none":"underline");continue}if(a==="NOWRAP"){s.toLowerCase()==="true"&&r("white-space","nowrap");continue}if(a==="ELLIPSIS"){s.toLowerCase()==="true"&&(r("text-overflow","ellipsis"),r("overflow","hidden"),r("white-space","nowrap"));continue}if(a==="WIDTH"){let l=s.toLowerCase();l==="fit"?r("width","fit-content"):l==="full"?r("width","100%"):/^[0-9.]+ch$/.test(l)?r("max-width",s):r("width",s);continue}if(a==="ASPECT"){/^[0-9.]+\s*\/\s*[0-9.]+$/.test(s)&&(r("aspect-ratio",s.replace(/\s+/g,"")),r("object-fit","cover"));continue}if(a==="POSITION"){/^[0-9.]+%\s+[0-9.]+%$/.test(s)&&r("object-position",s);continue}if(a==="LIFT"){/^[0-9.]+px$/.test(s)&&r("transform",`translateY(-${s})`);continue}let o=Tc[a];o&&r(o,s)}return n}var ma={card:"0 12px 34px rgba(0,0,0,0.35)",soft:"0 6px 18px rgba(0,0,0,0.18)"},Lc={BUTTON:"button",LINK:"a",IMAGE:"img",INPUT:"input",FORM:"form",LIST:"ul",ITEM:"li",TEXT:"span",HEADER:"header",NAV:"nav",MAIN:"main",SECTION:"section",FOOTER:"footer",DIV:"div",TABLE:"table",SIDEBAR:"aside",ROW:"tr",COLUMNS:".cols",CAROUSEL:".car",CELL:"td",CODE:"pre",VIDEO:"video",BODY:"body",H1:"h1",H2:"h2",H3:"h3",P:"p"},Ac="system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif";function re(t){if(/[{};<>\n\r]/.test(t))return!1;let e=t.toLowerCase();return!(e.includes("url(")||e.includes("expression("))}function Z(t){return t.trim().replace(/\s+/g," ").replace(/\s*,\s*/g,",")}function v(t,e,n){t.set(e,n)}function sr(t,e,n={}){for(let[r,i]of _i(e,n))v(t,r,i)}function ae(t,e){let n=(t??[]).find(r=>r.name.toUpperCase()===e);return n&&typeof n.value=="string"?n.value:void 0}function Yi(t){if(!t)return null;let e=t.split(",").map(n=>n.trim()).filter(Boolean);return e.length>0?e:null}function Cc(t){let e=!0;for(let n of t)/px$/.test(n)?parseFloat(n)>80&&(e=!1):n!=="auto"&&(e=!1);return e}function vn(t){return[...t].map(([e,n])=>`${e}:${n}`).join(";")}function Vi(t){let e=new Map,n=0,r=()=>(n+=1,{name:`k-x${n}`,base:new Map,mobile:new Map,tablet:new Map,extra:[]}),i=(a,s)=>{let o=ae(a,"PADDINGSMALL");o&&re(o)&&v(s.mobile,"padding",Z(o));let l=ae(a,"SIZESMALL");l&&re(l)&&v(s.mobile,"font-size",Z(l));let c=ae(a,"WIDTHSMALL");c&&re(c)&&v(s.mobile,"width",Z(c));let d=ae(a,"HEIGHTSMALL");d&&re(d)&&v(s.mobile,"height",Z(d));let p=ae(a,"ASPECTSMALL");p&&/^[0-9.]+\s*\/\s*[0-9.]+$/.test(p.trim())&&(v(s.mobile,"aspect-ratio",p.trim().replace(/\s+/g,"")),v(s.mobile,"object-fit","cover"));let u=ae(a,"ASPECTMID");u&&/^[0-9.]+\s*\/\s*[0-9.]+$/.test(u.trim())&&(v(s.tablet,"aspect-ratio",u.trim().replace(/\s+/g,"")),v(s.tablet,"object-fit","cover"));let f=ae(a,"POSITIONSMALL");f&&/^[0-9.]+%\s+[0-9.]+%$/.test(f.trim())&&v(s.mobile,"object-position",Z(f));let h=ae(a,"POSITIONMID");h&&/^[0-9.]+%\s+[0-9.]+%$/.test(h.trim())&&v(s.tablet,"object-position",Z(h));let b=(ae(a,"HIDE")??"").trim().toLowerCase();b==="small"&&v(s.mobile,"display","none"),b==="mid"&&(v(s.mobile,"display","none"),v(s.tablet,"display","none"))};return se(t.page?.body?.children??[],a=>{let s=a.kind==="Container"||a.kind==="Form"?a.props??[]:a.kind==="Leaf"?a.props??[]:"props"in a?a.props??[]:[],o=null,l=()=>(o||(o=r()),o);["PADDINGSMALL","SIZESMALL","WIDTHSMALL","HEIGHTSMALL","ASPECTSMALL","ASPECTMID","POSITIONSMALL","POSITIONMID","HIDE"].some(b=>ae(s,b)!==void 0)&&i(s,l());let d=ae(s,"FOCUSCOLOR"),p=(ae(s,"FOCUSRING")??"").trim().toLowerCase()==="always";if(d&&re(d)||p){let b=l(),m=a.kind==="Input",y=d&&re(d)?Z(d):"#1B5FD9";b.extra.push(`.${b.name}:${p?"focus":"focus-visible"}{outline:3px solid ${y};outline-offset:2px${m?`;border-color:${y}`:""}}`)}let u=ae(s,"GLOW");if(u&&re(u)){let b=l();v(b.base,"position","relative"),b.extra.push(`.${b.name}::after{content:"";position:absolute;right:-30px;top:-30px;width:120px;height:120px;background:radial-gradient(circle,${Z(u)},transparent 70%);pointer-events:none}`)}if(a.kind==="Container"&&a.tag==="COLUMNS"){let b=Yi(ae(s,"RATIOS")),m=a.children.length;if(b){let y=l();v(y.base,"grid-template-columns",b.join(" "));let x=(ae(s,"VALIGN")??"").trim().toLowerCase();x==="center"?v(y.base,"align-items","center"):x==="bottom"?v(y.base,"align-items","end"):x==="top"&&v(y.base,"align-items","start"),(ae(s,"JUSTIFY")??"").trim().toLowerCase()==="space-between"&&v(y.base,"justify-content","space-between");let g=b.reduce((O,$)=>O+(/px$/.test($)?parseFloat($):0),0),T=b.some(O=>/fr$/.test(O)),L=b.some(O=>O==="auto"),C=Cc(b);m===2&&b[0]!==b[1]&&!C?v(y.tablet,"grid-template-columns","1fr"):m>=3&&!C&&v(y.tablet,"grid-template-columns","1fr 1fr"),!C&&(g>0||T||L)&&v(y.mobile,"grid-template-columns","1fr"),g>0&&!C&&v(y.tablet,"grid-template-columns","1fr")}}if(a.kind==="Container"&&a.tag==="CAROUSEL"){let b=l(),m=ae(s,"SLIDEWIDTH");m&&/^[0-9.]+px$/.test(m.trim())&&b.extra.push(`.${b.name} figure{flex:0 0 min(82vw,${m.trim()})}`);let y=ae(s,"GAP");y&&re(y)&&b.extra.push(`.${b.name} .car-track{gap:${Z(y)}}`);let x=ae(s,"TRACKPAD");x&&/^[0-9.]+px$/.test(x.trim())&&b.extra.push(`.${b.name} .car-track{padding-top:${x.trim()}}`);let g=ae(s,"DOTCOLOR");g&&re(g)&&b.extra.push(`.${b.name} .car-dot{background:${Z(g)}}`);let T=ae(s,"DOTACTIVECOLOR");T&&re(T)&&b.extra.push(`.${b.name} .car-dot.active{background:${Z(T)};transform:scale(1.25)}`);let L=ae(s,"BTNBACKGROUND"),C=ae(s,"BTNBORDER");(L&&re(L)||C&&re(C))&&b.extra.push(`.${b.name} .car-prev,.${b.name} .car-next{${L?`background:${Z(L)};`:""}${C?`border:${Z(C)}`:""}}`);let O=ae(s,"BACKGROUND"),$=ae(s,"BORDER"),H=ae(s,"RADIUS"),R=ae(s,"SHADOW"),G=[];if(O&&re(O)&&G.push(`background:${Z(O)}`),$&&re($)&&G.push(`border:${Z($)}`),H&&re(H)&&G.push(`border-radius:${Z(H)}`),R&&re(R)){let Xe=ma[R.trim().toLowerCase()];Xe?G.push(`box-shadow:${Xe}`):ha(R)&&G.push(`box-shadow:${Z(R)}`)}G.push("overflow:hidden"),b.extra.push(`.${b.name} figure{${G.join(";")}}`);let ee=H?parseFloat(H):NaN,F=$&&parseFloat($)||0,oe=Number.isFinite(ee)?Math.max(0,ee-F):14,X=ae(s,"ASPECT"),S=ae(s,"POSITION"),D=[`border-radius:${oe}px ${oe}px 0 0`,"object-fit:cover","width:100%","display:block"];X&&/^[0-9.]+\s*\/\s*[0-9.]+$/.test(X.trim())&&D.push(`aspect-ratio:${X.trim().replace(/\s+/g,"")}`,"height:auto"),S&&/^[0-9.]+%\s+[0-9.]+%$/.test(S.trim())&&D.push(`object-position:${Z(S)}`),b.extra.push(`.${b.name} figure img{${D.join(";")}}`);let U=ae(s,"RESULTCOLOR");U&&re(U)&&b.extra.push(`.${b.name} .car-result{color:${Z(U)}}`);let j=ae(s,"METACOLOR");j&&re(j)&&b.extra.push(`.${b.name} .car-meta{color:${Z(j)}}`);let ce=ae(s,"TAGBACKGROUND"),J=ae(s,"TAGBORDER"),le=ae(s,"TAGCOLOR"),Ne=[];ce&&re(ce)&&Ne.push(`background:${Z(ce)}`),J&&re(J)&&Ne.push(`border:${Z(J)}`),le&&re(le)&&Ne.push(`color:${Z(le)}`),Ne.length>0&&b.extra.push(`.${b.name} .car-tag{${Ne.join(";")}}`)}if(a.kind==="Container"&&a.tag==="LIST"&&(ae(s,"MARKER")??"").trim().toLowerCase()==="check"){let b=l();b.extra.push(`.${b.name}{list-style:none;padding:0;margin:0;display:grid;gap:12px}.${b.name} li{display:flex;gap:12px;align-items:flex-start}.${b.name} li::before{content:"";flex:none;width:24px;height:24px;margin-top:1px;border-radius:50%;border:1px solid rgba(31,170,85,.5);background:rgba(31,170,85,.2) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%238ff0b3' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M20 6L9 17l-5-5'/%3E%3C/svg%3E") center/14px no-repeat}`)}if(a.kind==="Form"&&(ae(s,"COLUMNS")??"").trim()==="2"){let b=l();v(b.base,"display","grid"),v(b.base,"grid-template-columns","1fr 1fr");let m=ae(s,"GAP");v(b.base,"gap",m&&re(m)?Z(m):"16px"),v(b.mobile,"grid-template-columns","1fr"),b.extra.push(`.${b.name} .k-field{display:flex;flex-direction:column;gap:7px}.${b.name} .k-field label{margin:0}.${b.name} input,.${b.name} select,.${b.name} textarea{max-width:none;width:100%;box-sizing:border-box}.${b.name} .k-full{grid-column:1/-1}`)}let h=o;h!==null&&(h.base.size>0||h.mobile.size>0||h.tablet.size>0||h.extra.length>0)&&e.set(a,h)}),e}function ga(t,e,n){let r=[],i={};if(t.extends&&!n.has(t.name)){let a=e.get(t.extends);if(a){let s=ga(a,e,new Set([...n,t.name]));r.push(...s.base);for(let[o,l]of Object.entries(s.variants))i[o]=[...l??[]]}}r.push(...t.props);for(let[a,s]of Object.entries(t.variants))s&&(i[a]=[...i[a]??[],...s.props]);return{base:r,variants:i}}function Nc(t){let e=Lc[t.toUpperCase()];if(e)return e;let n=t.toLowerCase();return/^[a-z][a-z0-9]*$/.test(n)?n:null}function ba(t){let e=t.page,n=e?.body?.children??[],r=new Map;for(let k of e?.style?.rules??[])r.set(k.selector.toUpperCase(),k.props);let i=(k,N)=>{let B=r.get(k)?.find(M=>M.name.toUpperCase()===N);return B&&typeof B.value=="string"?B.value:void 0},a=i("BUTTON","BACKGROUND")??"#0b57d0",s=i("LINK","COLOR")??"#0b57d0",o=new Set,l=!1,c=!1,d=!1,p=!1,u=i("HEADER","BACKGROUND")!==void 0,f=!1,h=(i("HEADER","STICKY")??"").trim().toLowerCase()==="true",b=!1,m=!1;se(n,k=>{if(k.kind==="Container"){o.add(k.tag);let N=k.props??[],B=M=>N.some(Y=>Y.name.toUpperCase()===M);k.tag==="HEADER"&&B("BACKGROUND")&&(u=!0),k.tag==="HEADER"&&k.children.some(M=>M.kind==="Container"&&M.tag==="NAV")&&(f=!0),k.tag==="HEADER"&&N.some(M=>M.name.toUpperCase()==="STICKY"&&typeof M.value=="string"&&M.value.trim().toLowerCase()==="true")&&(h=!0),B("BACKGROUNDIMAGE")&&(b=!0),k.tag==="SECTION"&&B("BACKGROUND")&&(m=!0)}else k.kind==="Form"?o.add("FORM"):k.kind==="Leaf"?o.add(k.tag):o.add(k.kind.toUpperCase());if(k.kind==="Button"){let N=k.props.find(B=>B.name.toUpperCase()==="VARIANT");if(N&&typeof N.value=="string"){let B=N.value.trim().toLowerCase();B==="dark"&&(l=!0),B==="outline"&&(c=!0),B==="pill"&&(d=!0)}}if(k.kind==="Link"){k.props.some(B=>B.name.toUpperCase()==="BACKGROUND")&&(p=!0);let N=k.props.find(B=>B.name.toUpperCase()==="CLASS");if(N&&typeof N.value=="string"){let B=e?.styles?.classes??[],M=new Map(B.map(z=>[z.name,z])),Y=(z,ie)=>{if(ie.has(z))return!1;let te=M.get(z);return te?te.props.some(pe=>pe.name.toUpperCase()==="BACKGROUND")?!0:te.extends?Y(te.extends,new Set([...ie,z])):!1:!1};N.value.split(/\s+/).some(z=>Y(z,new Set))&&(p=!0)}}});for(let k of e?.style?.rules??[])k.props.some(N=>N.name.toUpperCase()==="BACKGROUNDIMAGE")&&(b=!0);i("SECTION","BACKGROUND")&&(m=!0);let y=e?.style?.props.find(k=>k.name.toUpperCase()==="WIDTH"),x=y&&typeof y.value=="string"?parseFloat(y.value):NaN,g=Number.isFinite(x)&&x>=480&&x<=1600?Math.round(x):860,T=ae(e?.style?.props,"GUTTER"),L=T?parseFloat(T):NaN,C=Number.isFinite(L)&&L>=0?L:20,O=ae(e?.style?.props,"SPACING"),$=O?parseFloat(O):NaN,H=Number.isFinite($)&&$>=0?$:null,R=i("HEADER","HEIGHT"),G=R?parseFloat(R):NaN,ee=Number.isFinite(G)&&G>0,F=Vi(t),oe=new Map,X=[],S=k=>{let N=oe.get(k);return N||(N=new Map,oe.set(k,N)),N};v(S("*"),"box-sizing","border-box");let D=S("body");if(v(D,"margin","0"),v(D,"font-family",Ac),v(D,"line-height","1.6"),v(D,"overflow-wrap","anywhere"),n.length>0){let k=S(".wrap");v(k,"max-width",`${g+C*2}px`),v(k,"margin","0 auto"),v(k,"padding",`0 ${C}px`),v(k,"box-sizing","border-box")}if(H!==null){let k=S("h1,h2,h3,p,ul,ol,figure,blockquote,pre,table,form,.cols,a.k-link");v(k,"margin-top","0"),v(k,"margin-bottom",`${H}px`);let N=S(":is(h1,h2,h3,p,ul,ol,figure,blockquote,pre,table,form,.cols,a.k-link):last-child");v(N,"margin-bottom","0");let B=S("h2:not(:first-child)");v(B,"margin-top",`${H*2}px`);let M=S("h3:not(:first-child)");v(M,"margin-top",`${Math.round(H*1.5)}px`);let Y=S("li");v(Y,"margin-bottom",`${Math.max(4,Math.round(H/2))}px`);let z=S("li:last-child");v(z,"margin-bottom","0")}if(o.has("COLUMNS")){let k=S(".cols");v(k,"display","grid");let N=S(".cols>*");v(N,"min-width","0"),X.push("@media(max-width:760px){.cols{grid-template-columns:1fr!important}.cols-2m{grid-template-columns:1fr 1fr!important}.cols-flow{display:flex;flex-wrap:wrap}.cols-flow>*{flex:0 1 auto;max-width:100%}}")}if(o.has("HEADER")||o.has("SIDEBAR")){let k=S(".k-tgl");v(k,"position","absolute"),v(k,"opacity","0"),v(k,"width","1px"),v(k,"height","1px"),v(k,"overflow","hidden")}if(o.has("HEADER")){let k=S(".k-mnav-b");v(k,"display","none"),X.push("@media(max-width:759px){.k-mnav-b{display:inline-flex;align-items:center;justify-content:center;width:46px;height:46px;border:1px solid rgba(127,127,127,.45);border-radius:12px;cursor:pointer;order:3;margin-left:auto;flex:none}.k-tgl:focus-visible+.k-mnav-b{outline:3px solid #0b57d0;outline-offset:2px}header .wrap{flex-wrap:wrap;gap:6px 8px}header h1,header h2{font-size:clamp(16px,4.6vw,28px)!important;min-width:0;flex:0 1 auto;letter-spacing:0}header .wrap>div{order:4;flex-basis:100%}header .wrap>img{order:1}header .wrap>h1,header .wrap>h2{order:2}header a.pill{order:2;padding:8px 12px;min-height:44px;font-size:13px}header nav.k-mnav{display:none;order:4;flex-basis:100%;flex-direction:column;align-items:stretch;margin:6px 0 4px}header nav.k-mnav a{display:block;padding:12px 10px;margin:0;border-top:1px solid rgba(127,127,127,.25)}header .k-tgl:checked~nav.k-mnav{display:flex}}"),ee&&X.push("@media(max-width:900px){.k-mnav-b{display:inline-flex;align-items:center;justify-content:center;width:48px;height:48px;border:1px solid rgba(255,255,255,.14);border-radius:12px;background:rgba(255,255,255,.07);cursor:pointer;order:3;margin-left:auto;flex:none}.k-tgl:focus-visible+.k-mnav-b{outline:3px solid #0b57d0;outline-offset:2px}header .wrap{flex-wrap:wrap}header nav.k-mnav{display:none;order:4;flex-basis:100%;flex-direction:column;align-items:stretch;border-top:1px solid rgba(255,255,255,.14);padding:8px 0 14px;margin:0}header nav.k-mnav a{display:flex;align-items:center;min-height:48px;padding:10px 6px;margin:0;border-bottom:1px solid rgba(255,255,255,.06);border-radius:0}header nav.k-mnav a.pill{width:100%;margin-top:10px;justify-content:center}header .k-tgl:checked~nav.k-mnav{display:flex}}");let N=!1;if(se(n,B=>{B.kind==="Container"&&B.tag==="FOOTER"&&se(B.children,M=>{M.kind==="Container"&&M.tag==="NAV"&&(N=!0)})}),X.push(`@media(max-width:759px){nav:not(.k-mnav):not(.callbar){display:flex;flex-wrap:nowrap;overflow-x:auto;-webkit-overflow-scrolling:touch;scrollbar-width:none}nav:not(.k-mnav):not(.callbar) a{flex:none}${N?"footer nav:not(.k-mnav):not(.callbar){flex-wrap:wrap}":""}}`),N){let B=S("footer nav");v(B,"display","flex"),v(B,"flex-wrap","wrap"),v(B,"gap","2px 20px");let M=S("footer nav a");v(M,"margin-right","0")}}if(o.has("CALLBAR")){let k=S(".callbar");v(k,"display","none");let N=i("CALLBAR","RADIUS")??"14px",B=i("CALLBAR","SIZE"),M=ee?900:760,Y=0;se(n,ie=>{ie.kind==="Container"&&ie.tag==="CALLBAR"&&(Y+=ie.children.filter(te=>te.kind==="Link"||te.kind==="Button").length)});let z=Y>=3?"clamp(12px,3.4vw,15px)":"clamp(13px,4.2vw,17px)";X.push(`@media(max-width:${M}px){.callbar{display:flex;position:fixed;left:0;right:0;bottom:0;z-index:60;gap:10px;padding:10px 12px calc(10px + env(safe-area-inset-bottom));background:rgba(5,15,38,.96)}.callbar a,.callbar button{flex:1 1 0;min-width:0;display:inline-flex;align-items:center;justify-content:center;min-height:52px;border-radius:${re(N)?Z(N):"14px"};font-weight:800;text-decoration:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding:0 10px${B&&re(B)?`;font-size:${Z(B)}`:`;font-size:${z}`}}body{padding-bottom:96px}}`)}if(o.has("CAROUSEL")){let k=S(".car-track");v(k,"display","flex"),v(k,"gap","18px"),v(k,"overflow-x","auto"),v(k,"scroll-snap-type","x mandatory"),v(k,"scrollbar-width","none"),v(k,"padding-bottom","14px"),v(k,"scroll-behavior","smooth");let N=S(".car figure");v(N,"flex","0 0 calc((100% - (var(--pv,1) - 1)*18px)/var(--pv,1))"),v(N,"scroll-snap-align","start"),v(N,"margin","0"),v(N,"min-width","0");let B=S(".car figure img");v(B,"border-radius","14px");let M=S(".car figcaption");v(M,"padding","12px 4px 0");let Y=S(".car .car-name");v(Y,"font-size","20.8px"),v(Y,"font-weight","900"),v(Y,"line-height","1.1"),v(Y,"letter-spacing",".624px"),v(Y,"text-transform","uppercase"),v(Y,"margin","0");let z=i("H3","FONT");z&&re(z)&&v(Y,"font-family",Z(z));let ie=S(".car .car-result");v(ie,"font-size","15.2px"),v(ie,"font-weight","700"),v(ie,"margin","3px 0 0");let te=S(".car .car-meta");v(te,"display","flex"),v(te,"justify-content","space-between"),v(te,"align-items","center"),v(te,"margin","6px 0 0"),v(te,"font-size","14.08px");let pe=S(".car .car-tag");v(pe,"font-size","12px"),v(pe,"font-weight","800"),v(pe,"padding","3px 10px"),v(pe,"border-radius","999px"),v(pe,"line-height","1.6"),v(pe,"white-space","nowrap");let de=S(".car-ctl");v(de,"display","flex"),v(de,"align-items","center"),v(de,"gap","14px"),v(de,"margin-top","6px");let he=S(".car-prev,.car-next");v(he,"width","48px"),v(he,"height","48px"),v(he,"border-radius","50%"),v(he,"border","1px solid #999"),v(he,"background","transparent"),v(he,"color","inherit"),v(he,"font-size","22px"),v(he,"cursor","pointer");let ke=S(".car-dots");v(ke,"display","flex"),v(ke,"gap","8px"),v(ke,"flex","1"),v(ke,"justify-content","center");let ve=S(".car-dot");v(ve,"width","12px"),v(ve,"height","12px"),v(ve,"border-radius","50%"),v(ve,"border","0"),v(ve,"padding","0"),v(ve,"background","#999"),v(ve,"cursor","pointer");let Fe=S(".car-dot.active");v(Fe,"background",a),X.push("@media(max-width:759px){.car figure{flex-basis:100%}}")}if(p){let k=S("a.pill");v(k,"display","inline-flex"),v(k,"align-items","center"),v(k,"justify-content","center"),v(k,"padding","12px 22px"),v(k,"border-radius","999px"),v(k,"text-decoration","none"),v(k,"font-weight","700"),v(k,"min-height","48px"),v(k,"text-align","center"),v(k,"gap","12.4px"),v(k,"line-height","1.6");let N=S("a.pill img.k-ic,button img.k-ic");v(N,"flex","none");let B=S("main a.pill");v(B,"margin","0 12px 12px 0")}if(b){let k=S(".k-bgsec");v(k,"position","relative"),v(k,"overflow","hidden");let N=S(".k-bg");v(N,"position","absolute"),v(N,"inset","0"),v(N,"width","100%"),v(N,"height","100%"),v(N,"object-fit","cover");let B=S(".k-ov");v(B,"position","absolute"),v(B,"inset","0");let M=S(".k-bgsec>.wrap");v(M,"position","relative")}{let k=[];for(let[N,B]of[["h1","H1"],["h2","H2"]]){let M=i(B,"SIZE"),Y=M?parseFloat(M):NaN;Number.isFinite(Y)&&Y>40&&k.push(`${N}{font-size:${Math.max(20,Math.round(Y*.55))}px}`)}k.length>0&&X.push(`@media(max-width:759px){${k.join("")}}`)}if(o.has("NAV")||o.has("LINK")){let k=S("nav a");v(k,"margin-right","16px"),v(k,"text-decoration","none"),v(k,"padding","10px 6px"),v(k,"display","inline-block");let N=S("a.k-link");v(N,"display","block"),v(N,"min-height","44px");let B=i("LINK","MARGINBOTTOM");B&&re(B)&&v(N,"margin-bottom",Z(B));let M=S("nav a.k-link");v(M,"display","inline-flex"),v(M,"align-items","center"),v(M,"margin-bottom","0");let Y=i("LINK","SIZE");Y&&re(Y)&&v(k,"font-size",Z(Y));let z=i("LINK","WEIGHT");if(z&&re(z)&&v(k,"font-weight",Z(z)),ee){v(k,"padding","12px"),v(k,"border-radius","10px"),v(k,"min-height","44px"),v(k,"margin-right","4px");let ie=S("header nav a:hover");v(ie,"background","rgba(255,255,255,.08)"),v(ie,"color","#fff")}}if(o.has("BUTTON")){let k=S("button");if(v(k,"border","0"),v(k,"padding","12px 22px"),v(k,"min-height","48px"),v(k,"cursor","pointer"),v(k,"font-size","16px"),v(k,"display","inline-flex"),v(k,"align-items","center"),v(k,"justify-content","center"),v(k,"line-height","1.6"),v(k,"font-family","inherit"),l){let N=S("button.dark");v(N,"background","#282A35"),v(N,"color","#fff")}if(c){let N=S("button.outline");v(N,"background","transparent"),v(N,"border",`2px solid ${a}`),v(N,"color",a)}if(d){let N=S("button.pill");v(N,"border-radius","999px")}}if(o.has("SIDEBAR")){let k=i("SIDEBAR","WIDTH")??"250px",N=S("aside");v(N,"width",k),v(N,"float","left"),v(N,"background",i("SIDEBAR","BACKGROUND")??"#E7E9EB");let B=i("SIDEBAR","PADDING");v(N,"padding",B&&re(B)?Z(B):"24px 12px");let M=S("aside h3");v(M,"padding","8px 12px"),v(M,"margin","0");let Y=S("aside a");v(Y,"display","block"),v(Y,"padding","10px 12px"),v(Y,"text-decoration","none"),v(Y,"color","inherit");let z=S("aside a.active"),ie=i("LINK","ACTIVEBACKGROUND");if(ie&&re(ie)?(v(z,"background",Z(ie)),v(z,"color","inherit")):(v(z,"background",a),v(z,"color","#fff")),o.has("MAIN")){let pe=S("main"),de=parseFloat(k);v(pe,"margin-left",Number.isFinite(de)?`${de+32}px`:"282px")}let te=S(".k-sb-b");v(te,"display","none"),X.push("@media(max-width:759px){aside{width:100%;float:none;padding:0}main{margin-left:0}.k-sb-b{display:flex;align-items:center;justify-content:space-between;padding:14px 20px;font-weight:700;cursor:pointer}.k-tgl:focus-visible+.k-sb-b{outline:3px solid #0b57d0;outline-offset:-3px}aside .sb-links{display:none;padding-bottom:10px}aside .k-tgl:checked~.sb-links{display:block}}")}if(o.has("CODE")){let k=S("pre");v(k,"background",i("CODE","BACKGROUND")??"#fff"),v(k,"border-left",`5px solid ${s}`),v(k,"padding","16px 18px"),v(k,"overflow-x","auto"),v(k,"max-width","100%");let N=i("CODE","BACKGROUND")??"#fff";if((()=>{let M=!1,Y=z=>{for(let ie of z)ie.kind==="Leaf"&&ie.tag==="CODE"&&(ie.codeTitle!==void 0||ie.highlight)&&(M=!0),ie.kind==="Container"&&Y(ie.children)};return Y(t.page?.body?.children??[]),M})()){let M=(()=>{let te=/^#([0-9a-fA-F]{6})$/.exec(N.trim());if(!te)return!1;let pe=parseInt(te[1],16);return(.299*(pe>>16&255)+.587*(pe>>8&255)+.114*(pe&255))/255<.45})(),Y=S(".codewin");v(Y,"border","1px solid #dddddd"),v(Y,"border-radius","8px"),v(Y,"overflow","hidden"),v(Y,"margin","0 0 16px");let z=S(".codebar");v(z,"display","flex"),v(z,"align-items","center"),v(z,"gap","7px"),v(z,"padding","9px 12px"),v(z,"background",M?"rgba(255,255,255,0.08)":"rgba(127,127,127,0.12)"),v(z,"font-size","13px"),v(z,"font-weight","700");let ie=S(".cdot");v(ie,"width","11px"),v(ie,"height","11px"),v(ie,"border-radius","50%"),v(ie,"background","#e8262f"),v(S(".cdot:nth-child(2)"),"background","#f5a623"),v(S(".cdot:nth-child(3)"),"background","#1faa55"),v(S(".codetitle"),"margin-left","6px"),v(S(".codewin pre"),"margin","0"),v(S(".codewin pre"),"border-left","none"),v(S(".codewin pre"),"border-radius","0"),v(S(".tk-k"),"color",M?"#ff7b72":"#cf222e"),v(S(".tk-s"),"color",M?"#a5d6ff":"#0a3069"),v(S(".tk-c"),"color",M?"#8b949e":"#6e7781"),v(S(".tk-n"),"color",M?"#79c0ff":"#0550ae")}v(k,"font-family","Consolas,'Courier New',monospace"),v(k,"line-height","1.6")}if(o.has("TABLE")){let k=S("table");v(k,"border-collapse","collapse"),v(k,"width","100%");let N=S("th"),B=i("TABLE","BACKGROUND"),M=i("TABLE","COLOR"),Y=i("BUTTON","COLOR")??"#fff";v(N,"background",B&&re(B)?Z(B):a),v(N,"color",M&&re(M)?Z(M):B?"inherit":Y),v(N,"text-align","left");let z=i("CELL","PADDING"),ie=z&&re(z)?Z(z):"10px 14px";v(N,"padding",ie);let te=S("td");v(te,"padding",ie),v(te,"border-bottom","1px solid rgba(127,127,127,0.25)");let pe=S("tr:nth-child(even) td");v(pe,"background","rgba(127,127,127,0.07)"),X.push("@media(max-width:759px){table{display:block;overflow-x:auto;max-width:100%;font-size:13px;-webkit-overflow-scrolling:touch}th,td{padding:8px 8px;overflow-wrap:break-word}}")}if(o.has("SECTION")&&i("SECTION","BACKGROUND")){let k=S("section");v(k,"padding","16px 20px"),v(k,"border-radius",i("SECTION","RADIUS")??"6px"),v(k,"margin","16px 0")}if(m){let k=S("section.band");v(k,"border-radius","0"),v(k,"margin","0"),v(k,"padding-left","0"),v(k,"padding-right","0")}if(o.has("IMAGE")){let k=S("img");v(k,"max-width","100%"),v(k,"height","auto")}if(o.has("FORM")||o.has("INPUT")){let k=S("form label");v(k,"display","block"),v(k,"margin","16px 0 8px");let N=S("form input");v(N,"width","100%"),v(N,"max-width","420px"),v(N,"padding","12px"),v(N,"border","1px solid #ccc"),v(N,"border-radius","6px"),v(N,"min-height","48px"),v(N,"font-size","16px");let B=S("form select");v(B,"min-height","48px"),v(B,"font-size","16px");let M=S("form textarea");v(M,"width","100%"),v(M,"max-width","420px"),v(M,"padding","12px"),v(M,"border","1px solid #ccc"),v(M,"border-radius","6px"),v(M,"min-height","96px"),v(M,"font-size","16px"),v(M,"font-family","inherit"),v(N,"font-family","inherit"),v(B,"font-family","inherit");let Y=S("form input:focus,form select:focus,form textarea:focus");v(Y,"outline","3px solid rgba(43,127,255,.55)"),v(Y,"outline-offset","0")}let U=(()=>{let k;se(n,M=>{k===void 0&&M.kind==="Container"&&M.tag==="FOOTER"&&(k=M)});let N=M=>{if(k===void 0||k.kind!=="Container")return;let Y=(k.props??[]).find(de=>de.name.toUpperCase()==="CLASS");if(!Y||typeof Y.value!="string")return;let z=e?.styles?.classes??[],ie=new Map(z.map(de=>[de.name,de])),te=new Map,pe=(de,he)=>{if(he.has(de))return;he.add(de);let ke=ie.get(de);if(ke){ke.extends&&pe(ke.extends,he);for(let ve of ke.props)typeof ve.value=="string"&&te.set(ve.name.toUpperCase(),ve.value)}};for(let de of Y.value.split(/\s+/).filter(Boolean))pe(de,new Set);return te.get(M)},B=M=>k!==void 0&&k.kind==="Container"?ae(k.props,M):void 0;return{bg:B("BACKGROUND")??N("BACKGROUND")??i("FOOTER","BACKGROUND"),fg:B("COLOR")??N("COLOR")??i("FOOTER","COLOR")}})();if(o.has("FOOTER")){let k=S("footer a");v(k,"color","inherit"),v(k,"display","inline-flex"),v(k,"align-items","center"),v(k,"min-height","48px")}let j=e?.head?.props.find(k=>k.name.toUpperCase()==="BADGE");if(j!==void 0&&(j.value===!0||typeof j.value=="string"&&j.value.trim().toUpperCase()==="TRUE")){let k=S(".kelik-badge");if(v(k,"text-align","center"),v(k,"padding","18px"),v(k,"font-size","13px"),U.bg!==void 0&&re(U.bg)){v(k,"background",Z(U.bg));let M=U.fg!==void 0&&re(U.fg)?Z(U.fg):(Le("#ffffff",U.bg)??0)>=(Le("#000000",U.bg)??0)?"#ffffff":"#000000";v(k,"color",M)}let N=S(".kelik-badge a");v(N,"color","inherit");let B=S("footer>:last-child,footer .wrap>:last-child");v(B,"margin-bottom","0")}let J=e?.style;J&&sr(D,J.props,{global:!0});{if(u||f){let k=S("header .wrap");if(v(k,"display","flex"),v(k,"align-items","center"),v(k,"flex-wrap","wrap"),v(k,"gap",ee?"18px":"8px 26px"),v(k,"padding-top","10px"),v(k,"padding-bottom","10px"),f){let ve=S("header nav");v(ve,"margin-left","auto")}if(ee){v(k,"min-height",`${G}px`),v(k,"box-sizing","border-box");let ve=S("header"),Fe=i("HEADER","BORDERBOTTOM");Fe&&re(Fe)&&v(ve,"border-bottom",Z(Fe));let $t=i("HEADER","BLUR");$t&&/^[0-9.]+px$/.test($t.trim())&&(v(ve,"backdrop-filter",`blur(${$t.trim()})`),v(ve,"-webkit-backdrop-filter",`blur(${$t.trim()})`))}let N=S("header h1,header h2"),B=i("HEADER","SIZE");v(N,"font-size",B&&re(B)?Z(B):"28px"),v(N,"margin","0");let M=i("HEADER","FONT");M&&re(M)&&v(N,"font-family",Z(M));let Y=i("HEADER","WEIGHT");Y&&re(Y)&&v(N,"font-weight",Z(Y));let z=i("HEADER","LETTERSPACING");z&&re(z)&&v(N,"letter-spacing",Z(z));let ie=i("HEADER","LINEHEIGHT");ie&&re(ie)&&v(N,"line-height",Z(ie)),ee&&v(N,"text-transform","uppercase");let te=S("header nav");v(te,"margin-left","auto"),ee&&(v(te,"display","flex"),v(te,"align-items","center"),v(te,"gap","4px"));let pe=S("header a");v(pe,"color","inherit"),v(pe,"text-decoration","none");let de=S("header .wrap>a");v(de,"padding","10px 4px"),v(de,"display","inline-block");let he=S("header nav a.active"),ke=i("LINK","ACTIVEBACKGROUND");v(he,"background",ke&&re(ke)?Z(ke):"rgba(43,127,255,0.18)"),v(he,"border-radius","10px"),v(he,"padding",ee?"12px":"10px 12px"),ee&&v(he,"color","#fff")}if(h){let k=S("header");v(k,"position","sticky"),v(k,"top","0"),v(k,"z-index","50")}for(let k of J?.rules??[]){let N=Nc(k.selector);N&&sr(S(N),k.props,{selector:k.selector.toUpperCase()})}}let le="";for(let[k,N]of oe){if(N.size===0)continue;le+=`${k}{`;let B=!0;for(let[M,Y]of N)le+=`${B?"":";"}${M}:${Y}`,B=!1;le+="}"}let Ne=e?.styles?.classes??[],Xe=new Map(Ne.map(k=>[k.name,k])),nt=[],Pt=[],St=[],Et=[];for(let k of Ne){if(!/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(k.name))continue;let N=ga(k,Xe,new Set),B=new Map;sr(B,N.base);let M=new Map;for(let te of N.base)typeof te.value=="string"&&M.set(te.name.toUpperCase(),te.value);let Y=(M.get("VALIGN")??"").trim().toLowerCase();Y==="center"?v(B,"align-items","center"):Y==="bottom"?v(B,"align-items","end"):Y==="top"&&v(B,"align-items","start"),(M.get("JUSTIFY")??"").trim().toLowerCase()==="space-between"&&v(B,"justify-content","space-between"),(M.get("WRAP")??"").trim().toLowerCase()==="true"&&(v(B,"display","flex"),v(B,"flex-wrap","wrap"));let z=Yi(M.get("RATIOS"));z&&v(B,"grid-template-columns",z.join(" ")),["hover","active"].some(te=>(N.variants[te]??[]).some(pe=>pe.name.toUpperCase()==="LIFT"))&&v(B,"transition","transform .15s ease"),B.size>0&&(le+=`.${k.name}{${vn(B)}}`);for(let[te,pe]of[["hover",":hover"],["active",":active"],["focus",":focus-visible"]]){let de=N.variants[te];if(!de||de.length===0)continue;let he=new Map;sr(he,de),he.size>0&&(le+=`.${k.name}${pe}{${vn(he)}}`)}for(let[te,pe]of[["mobile",St],["tablet",Et]]){let de=N.variants[te];if(!de||de.length===0)continue;let he=new Map;sr(he,de);let ke=new Map;for(let Fe of de)typeof Fe.value=="string"&&ke.set(Fe.name.toUpperCase(),Fe.value);let ve=Yi(ke.get("RATIOS"));ve&&v(he,"grid-template-columns",ve.join(" ")),he.size>0&&pe.push(`.${k.name}{${vn(he)}}`)}}for(let k of F.values()){k.base.size>0&&(le+=`.${k.name}{${vn(k.base)}}`);for(let N of k.extra)le+=N;k.mobile.size>0&&nt.push(`.${k.name}{${vn(k.mobile)}}`),k.tablet.size>0&&Pt.push(`.${k.name}{${vn(k.tablet)}}`)}for(let k of X)le+=k;let Dt=[...Et,...Pt];Dt.length>0&&(le+=`@media(min-width:761px) and (max-width:1024px){${Dt.join("")}}`);let Oe=[...St,...nt];Oe.length>0&&(le+=`@media(max-width:760px){${Oe.join("")}}`);let Je=o.has("BUTTON")||o.has("LINK")||o.has("INPUT");le+="html{scroll-behavior:smooth}@keyframes k-enter{from{opacity:0;translate:0 8px}}body{animation:k-enter .25s ease-out}"+(Je?"a.pill,button{transition:transform .12s,background .15s,border-color .15s}a.pill:active,button:active{transform:scale(.97)}":"")+"@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}body{animation:none}"+(Je?"a.pill,button{transition:none}a.pill:active,button:active{transform:none}":"")+(o.has("CAROUSEL")?".car-track{scroll-behavior:auto}":"")+"}",(e?.data.length??0)>0&&(le+=ri),le+=da,_e(t).kinds.length>0&&(le+=pa);let W=Ct(t);return(W.hasParticles||W.hasParallax||W.hasGradient)&&(le+=fa),o.has("PLAYGROUND")&&(le+=Oc),le}var Oc='[data-kelik-playground]{border:1px solid rgba(127,127,127,.35);border-radius:14px;padding:24px;margin:24px 0}.k-pg-presets{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px}.k-pg-preset{border:1px solid rgba(127,127,127,.4);background:transparent;color:inherit;border-radius:999px;padding:10px 16px;min-height:44px;cursor:pointer;font:inherit;font-size:14px}.k-pg-preset[aria-pressed="true"]{border-color:#04aa6d;background:rgba(4,170,109,.14)}.k-pg-grid{display:grid;grid-template-columns:1fr 1fr;gap:16px}.k-pg-pane label,.k-pg-label{display:block;font-size:13px;font-weight:700;letter-spacing:.04em;margin-bottom:8px}.k-pg-src{width:100%;box-sizing:border-box;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:13px;line-height:1.55;border:1px solid rgba(127,127,127,.4);border-radius:10px;padding:12px;background:rgba(0,0,0,.25);color:inherit;resize:vertical}.k-pg-out{width:100%;border:1px solid rgba(127,127,127,.4);border-radius:10px;background:#fff}.k-pg-bar{display:flex;gap:16px;align-items:center;flex-wrap:wrap;margin-top:16px;font-size:14px}.k-pg-status{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:12.5px;opacity:.85}.k-pg-download{margin-left:auto;border:1px solid rgba(127,127,127,.4);background:transparent;color:inherit;border-radius:999px;padding:10px 16px;min-height:44px;cursor:pointer;font:inherit;font-size:14px}.k-pg-share{border:1px solid rgba(4,170,109,.55);background:rgba(4,170,109,.12);color:inherit;border-radius:999px;padding:10px 16px;min-height:44px;cursor:pointer;font:inherit;font-size:14px}.k-pg-bar select,.k-pg-bar input{min-height:44px;padding:8px 12px;font:inherit;border-radius:10px}.k-pg-diags{margin-top:10px;display:grid;gap:6px}.k-pg-diag{font-size:13.5px;border:1px solid rgba(127,127,127,.3);border-radius:9px;padding:8px 11px}.k-pg-diag.err{border-color:rgba(224,122,106,.6)}.k-pg-diag.ok{border-color:rgba(46,230,168,.5)}.k-pg-fix{opacity:.8}@media(max-width:760px){.k-pg-grid{grid-template-columns:1fr}}';var ar={escapeHtml:P,escapeAttr:E,getProp:w};function fi(t,e){if(t)return t.get(e.name)??t.get(e.name.replace(/^plugin:/i,""))}function P(t){return t.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;")}function E(t){return P(t).replace(/"/g,"&quot;").replace(/'/g,"&#39;")}function I(t,e){let n=t.find(r=>r.name.toUpperCase()===e);if(n)return typeof n.value=="string"?n.value:void 0}function Vt(t,e){let n=t.find(r=>r.name.toUpperCase()===e);return n?n.value===!0?!0:typeof n.value=="string"&&n.value.trim().toUpperCase()==="TRUE":!1}function We(t){let e=t.trim();return/^(javascript|vbscript)\s*:/i.test(e)||/^data\s*:\s*text\/html/i.test(e)?"#":e}var Ic={english:"en",urdu:"ur",arabic:"ar",german:"de",spanish:"es",french:"fr"};function Rc(t){if(!t)return"en";let e=t.trim().toLowerCase(),n=Ic[e];return n||(/^[a-z]{2}$/.test(e)?e:"en")}var Pc={H1:"h1",H2:"h2",H3:"h3",P:"p",TEXT:"span",ITEM:"li",CODE:"pre",CELL:"span"},Dc={HEADER:"header",NAV:"nav",MAIN:"main",SECTION:"section",FOOTER:"footer",DIV:"div",LIST:"ul",TABLE:"table",SIDEBAR:"aside",ROW:"tr",COLUMNS:"div",CAROUSEL:"div",CALLBAR:"nav"};function Re(t){if(/[{};<>\n\r]/.test(t))return!1;let e=t.toLowerCase();return!e.includes("url(")&&!e.includes("expression(")}function xn(t,e){let n=_i(t,{selector:e}).map(([c,d])=>`${c}:${d}`),r=c=>I(t,c),i=r("MARGINTOP");if(i&&i.trim().startsWith("-")&&n.push("position:relative"),e==="COLUMNS"){let c=(r("VALIGN")??"").trim().toLowerCase();c==="center"?n.push("align-items:center"):c==="bottom"?n.push("align-items:end"):c==="top"&&n.push("align-items:start"),(r("JUSTIFY")??"").trim().toLowerCase()==="space-between"&&n.push("justify-content:space-between")}else{let c=(r("VALIGN")??"").trim().toLowerCase();c==="center"?n.push("align-self:center"):c==="bottom"?n.push("align-self:end"):c==="top"&&n.push("align-self:start")}(r("WRAP")??"").trim().toLowerCase()==="true"&&n.push("display:flex","flex-wrap:wrap");let a=(r("ANCHOR")??"").trim().toLowerCase();if(a==="bottom"||a==="top"){let c=r("ANCHOROFFSET"),d=r("INSET"),p=c&&Re(c)?c.trim():"16px",u=d&&Re(d)?d.trim():"16px";n.push("position:absolute",`${a}:${p}`,`left:${u}`,`right:${u}`)}let s=(r("WIDTH")??"").trim().toLowerCase(),o=(r("ALIGN")??"").trim().toLowerCase();o==="center"&&(s==="fit"||/^[0-9.]+px$/.test(s))&&n.push("margin-left:auto","margin-right:auto"),o==="right"&&(s==="fit"||/^[0-9.]+px$/.test(s))&&n.push("margin-left:auto");let l=r("ICONGAP");return l&&Re(l)&&n.push(`gap:${l.trim()}`),n}function ut(t,e){let n=xn(t,e);return n.length>0?` style="${E(n.join(";"))}"`:""}function xa(t){return(I(t,"CLASS")??"").split(/\s+/).filter(e=>/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(e))}function Be(t,e,n,r=[]){let i=[...r,...xa(e)],a=n.genClasses?.get(t);a&&i.push(a.name);let s=[...new Set(i)];return s.length>0?` class="${E(s.join(" "))}"`:""}function $c(t){if(!t)return;let e=t.trim().toLowerCase();return e==="dark"?"rgba(0,0,0,0.45)":e==="light"?"rgba(255,255,255,0.55)":Re(t.trim())?t.trim():void 0}var Bc={TEXT:"text",EMAIL:"email",PASSWORD:"password",NUMBER:"number",TEL:"tel",DATE:"date",URL:"url",SEARCH:"search"};function Ue(t,e,n=!0){let r="",i=I(t,"ID");i&&(r+=` id="${E(i)}"`,e.ix.initiallyHidden.has(i)&&(r+=" hidden"));let a=I(t,"REVEAL");a&&(r+=` data-reveal="${E(a.trim().toLowerCase())}"`);let s=n?I(t,"SHOWIF"):void 0;if(s){let l=Gt(s);if(l){let c=JSON.stringify({field:Ge(l.field),op:l.op,value:l.value});r+=` data-showif="${E(c)}"`}}let o=I(t,"ARIA");return o&&(r+=` aria-label="${E(o)}"`),r}function Ji(t){return(t.page?.fonts??[]).map(e=>{let n=r=>{let i=w(e.props,r);return i&&typeof i.value=="string"?i.value:void 0};return{family:e.family,source:n("SOURCE")??"",weight:n("WEIGHT"),style:n("STYLE"),display:n("DISPLAY")}})}function zt(t,e,n){return I(t.rules.get(e)??[],n)}function Uc(t,e,n){let r=I(n,"BACKGROUNDIMAGE")??zt(t,e,"BACKGROUNDIMAGE");return r?{src:We(r),overlay:$c(I(n,"OVERLAY")??zt(t,e,"OVERLAY")),alt:I(n,"BGALT")??zt(t,e,"BGALT")??""}:null}function Xi(t){return t.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"")||"field"}function ka(t,e){let n=e,r=2;for(;t.usedIds.has(n);)n=`${e}-${r}`,r+=1;return t.usedIds.add(n),n}function ui(t,e,n=!0){let r=t.assets?.assets[e];if(!r||r.variants.length===0)return"";t.srcsetCount=(t.srcsetCount??0)+1;let i=` srcset="${E(ji(r))}" sizes="${E(Wi())}"`;return n&&(i+=` width="${r.width}" height="${r.height}"`),i}function ya(t){if(t===void 0)return;let e=t.trim().replace(/px$/i,"");return e===""?void 0:e}function Mc(t,e,n){let r=t.props;switch(t.kind){case"Image":{let i=We(I(r,"SOURCE")??I(r,"SRC")??""),a=I(r,"ALT")??"",s=I(r,"HEIGHT");n.imgCount=(n.imgCount??0)+1;let o=n.imgCount===1||s!==void 0&&s.trim().toLowerCase()!=="auto",l=`<img src="${E(i)}" alt="${E(a)}" loading="${o?"eager":"lazy"}" decoding="${o?"sync":"async"}"`,c=n.assets?.assets[i];c&&c.variants.length>0&&(n.srcsetCount=(n.srcsetCount??0)+1,l+=` srcset="${E(ji(c))}" sizes="${E(Wi())}"`,I(r,"WIDTH")||(l+=` width="${c.width}"`),s||(l+=` height="${c.height}"`));let d=ya(I(r,"WIDTH"));d&&(l+=` width="${E(d)}"`);let p=ya(s);p&&(l+=` height="${E(p)}"`);let u=xn(r,"IMAGE");if(s&&s.trim().toLowerCase()!=="auto"&&!u.some(f=>f.startsWith("aspect-ratio:"))){u.some(h=>h.startsWith("object-fit:"))||u.push("object-fit:cover"),u.push("display:block");let f=(I(r,"POSITION")??"center").trim().toLowerCase();u.some(h=>h.startsWith("object-position:"))||u.push(`object-position:${f==="top"?"50% 0%":f==="bottom"?"50% 100%":"50% 50%"}`),u.some(h=>h.startsWith("width:"))||u.push(d?`width:${d}px`:"width:100%")}return u.length>0&&(l+=` style="${E(u.join(";"))}"`),l+Be(t,r,n)+Ue(r,n)+">"}case"Slide":{let i=We(I(r,"SOURCE")??""),a=I(r,"ALT")??"",s=I(r,"CAPTION")??"",o=s.indexOf(" \u2014 "),l=s?o>=0?`<figcaption><strong>${P(s.slice(0,o))}</strong>${P(s.slice(o))}</figcaption>`:`<figcaption>${P(s)}</figcaption>`:"";return`<figure><img src="${E(i)}" alt="${E(a)}" loading="lazy" decoding="async"${ui(n,i)}>${l}</figure>`}case"Link":{let i=We(I(r,"URL")??"#"),a=I(r,"TEXT")??t.text??I(r,"URL")??"Link",s=(I(r,"DISABLED")??"").trim().toLowerCase()==="true",o=s?"":` href="${E(i)}"`,l=s?' aria-disabled="true"':"",c=I(r,"BACKGROUND"),d=xa(r).some(b=>n.classBgs?.has(b));if(c&&Re(c)||d){let b=xn(r,"LINK");!b.some(L=>L.startsWith("color:"))&&!d&&b.push("color:#ffffff"),s&&b.push("opacity:.5");let m=Vt(r,"ACTIVE")?' aria-current="page"':"",y=I(r,"ICON"),x=I(r,"ICONSIZE"),g=y&&Re(y)?`<img class="k-ic" src="${E(We(y.trim()))}" alt="" aria-hidden="true"${x&&Re(x)?` style="width:${E(x.trim())};height:${E(x.trim())}"`:""}>`:"",T=b.length>0?` style="${E(b.join(";"))}"`:"";return`<a${o}${Be(t,r,n,["pill"])}${m}${l}${T}${Ue(r,n)}>${g}${P(a)}</a>`}let p=Vt(r,"ACTIVE")?' aria-current="page"':"",u=Vt(r,"ACTIVE")?["k-link","active"]:["k-link"],f=xn(r,"LINK");s&&f.push("opacity:.5");let h=f.length>0?` style="${E(f.join(";"))}"`:"";return`<a${o}${Be(t,r,n,u)}${p}${l}${h}${Ue(r,n)}>${P(a)}</a>`}case"Button":{let i=(I(r,"ACTION")??"").trim().toUpperCase(),a=e&&i==="SUBMIT_FORM"?"submit":"button",s=i?` data-kelik-action="${E(i)}"`:"",o="",l=I(r,"ONCLICK");if(l!==void 0){let T=Ht(l);if(T)if(o=` data-kelik-onclick="${E(Ur(T))}"`,T.verb==="TOGGLE"||T.verb==="SHOW"||T.verb==="HIDE"){let L=n.ix.initiallyHidden.has(T.arg)?"false":"true";o+=` aria-expanded="${L}" aria-controls="${E(T.arg)}"`}else T.verb==="OPEN"&&(o+=` aria-haspopup="dialog" aria-controls="${E(T.arg)}"`)}let c=(I(r,"VARIANT")??"").trim().toLowerCase(),d=c==="dark"||c==="outline"||c==="pill"?[c]:[],p=xn(r,"BUTTON"),u=I(r,"BACKGROUND"),f=I(r,"COLOR");c==="outline"&&(u&&Re(u)&&p.push(`border-color:${u.trim()}`,`color:${u.trim()}`),f&&Re(f)&&p.push(`color:${f.trim()}`));let h=p.length>0?` style="${E(p.join(";"))}"`:"",b=I(r,"TEXT")??t.text??"Button",m=I(r,"ICON"),y=I(r,"ICONSIZE"),x=m&&Re(m)?`<img class="k-ic" src="${E(We(m.trim()))}" alt="" aria-hidden="true"${y&&Re(y)?` style="width:${E(y.trim())};height:${E(y.trim())}"`:""}>`:"",g=(I(r,"DISABLED")??"").trim().toLowerCase()==="true";return`<button type="${a}"${Be(t,r,n,d)}${s}${o}${h}${g?" disabled":""}${Ue(r,n)}>${x}${P(b)}</button>`}case"Input":{let i=I(r,"NAME")??"field",a=ka(n,`f-${Xi(i)}`),s=(I(r,"TYPE")??"TEXT").trim().toUpperCase(),o=I(r,"PLACEHOLDER"),l=(I(r,"DISABLED")??"").trim().toLowerCase()==="true",c=I(r,"LABELSIZE"),d=c&&Re(c)?` style="font-size:${E(c.trim())};font-weight:800"`:"",p=xn(r,"INPUT").filter(m=>!m.startsWith("font-size:")||I(r,"SIZE")!==void 0),u=p.length>0?` style="${E(p.join(";"))}"`:"",f=Be(t,r,n),h=`<label for="${E(a)}"${d}>${P(i)}</label>`;if(s==="SELECT"){let m=(I(r,"OPTIONS")??"").split("|").map(y=>y.trim()).filter(Boolean);h+=`<select id="${E(a)}" name="${E(i)}" data-kelik-field="${E(Ge(i))}"${f}${u}`,Vt(r,"REQUIRED")&&(h+=" required"),l&&(h+=" disabled"),h+=Ue(r,n,!1)+">",o&&(h+=`<option value="">${P(o)}</option>`);for(let y of m)h+=`<option>${P(y)}</option>`;h+="</select>"}else if(s==="TEXTAREA")h+=`<textarea id="${E(a)}" name="${E(i)}" data-kelik-field="${E(Ge(i))}"${f}${u}`,o&&(h+=` placeholder="${E(o)}"`),Vt(r,"REQUIRED")&&(h+=" required"),l&&(h+=" disabled"),h+=Ue(r,n,!1)+"></textarea>";else{let m=Bc[s]??"text";h+=`<input id="${E(a)}" type="${m}" name="${E(i)}" data-kelik-field="${E(Ge(i))}"${f}${u}`,o&&(h+=` placeholder="${E(o)}"`),Vt(r,"REQUIRED")&&(h+=" required"),l&&(h+=" disabled"),h+=Ue(r,n,!1)+">"}n.formCols===2&&(h=`<div class="k-field${(I(r,"FULL")??"").trim().toLowerCase()==="true"?" k-full":""}">${h}</div>`);let b=I(r,"SHOWIF");if(b){let m=Gt(b);if(m){let y=JSON.stringify({field:Ge(m.field),op:m.op,value:m.value}),x=m.op==="NOTEMPTY"||m.op==="EQUALS"?" hidden":"";return`<div data-showif="${E(y)}"${x}>${h}</div>`}}return h}case"Video":{let i=We(I(r,"SOURCE")??I(r,"SRC")??"");return`<video controls src="${E(i)}"${Ue(r,n)}></video>`}}}function Fc(t,e){let n=e.data.get(t.table),r=Yn(t),i=zn(t,n),a=i[1],s=n?.backend==="supabase"?' data-kelik-backend="supabase"':n?.backend==="mysql"||n?.backend==="postgres"?' data-kelik-backend="sql"':"";if(t.kind==="DataStats"){let c=m=>{let y=t.props.find(x=>x.name===m);return y!==void 0&&(y.value===!0||typeof y.value=="string"&&y.value.trim().toUpperCase()==="TRUE")},d=t.props.find(m=>m.name==="SUM"),p=d&&typeof d.value=="string"?d.value.split(",").map(m=>m.trim()).filter(m=>m!==""):[],u=[...c("COUNT")?["count"]:[],...p.map(m=>`sum:${m}`),...c("RECENT")?["recent"]:[]],f=i.slice(2,-1),h=u.map((m,y)=>`<div class="kd-stat"><span class="kd-stat-label">${P(f[y]??m)}</span><strong class="kd-stat-value" data-kelik-stat-value="${E(m)}"></strong></div>`).join(""),b=s+(p.length>0?` data-kelik-sum="${E(p.join(","))}"`:"")+(c("COUNT")?' data-kelik-count="true"':"")+(c("RECENT")?' data-kelik-recent="true"':"");return`<section class="kelik-data" data-kelik-table="${E(t.table)}" data-kelik-view="stats"${b}><h2>${P(r)}</h2><p class="kd-note">${P(a)}</p><div class="kd-stats">${h}</div><p class="kd-status" role="status">${P(Se.loadingStats)}</p></section>`}if(t.kind==="DataTable"){let c=Qr(t)?"true":"false",d=t.props.find(L=>L.name==="LIVE"),p=d!==void 0&&(d.value===!0||typeof d.value=="string"&&d.value.trim().toUpperCase()==="TRUE"),u=t.props.find(L=>L.name==="ROWCALL"),f=t.props.find(L=>L.name==="FILTER"),h=t.props.find(L=>L.name==="JOIN"),b=t.props.find(L=>L.name==="PAGE"),m=t.props.find(L=>L.name==="SEARCH"),y=t.props.find(L=>L.name==="SORT"),x=h&&typeof h.value=="string"?h.value.split(",").map(L=>L.trim()).filter(L=>L!==""):[],g=s+(p?' data-kelik-live="true"':"")+(u&&typeof u.value=="string"?` data-kelik-rowcall="${E(u.value)}" data-kelik-rowcall-label="${E(ei(t))}"`:"")+(f&&typeof f.value=="string"?` data-kelik-filter="${E(f.value)}"`:"")+(x.length>0?` data-kelik-join="${E(x.join(","))}"`:"")+(b&&typeof b.value=="string"&&b.value.trim()!==""?` data-kelik-page="${E(b.value.trim())}"`:"")+(m&&typeof m.value=="string"&&m.value.trim()!==""?` data-kelik-search="${E(m.value)}"`:"")+(y&&typeof y.value=="string"&&y.value.trim()!==""?` data-kelik-sort="${E(y.value)}"`:""),T=(n?.fields??[]).map(L=>`<th>${P(ze(L.name))}</th>`).join("")+x.map(L=>`<th>${P(Wn(L))}</th>`).join("");return`<section class="kelik-data" data-kelik-table="${E(t.table)}" data-kelik-view="table" data-kelik-editable="${c}"${g}><h2>${P(r)}</h2><p class="kd-note">${P(a)}</p><div class="kd-mount"><table class="kd-table"><thead><tr>${T}</tr></thead><tbody></tbody></table></div><p class="kd-status" role="status">${P(Se.loading)}</p></section>`}let o=_n(t,n),l=(n?.fields??[]).filter(c=>!c.owner).map(c=>{let d=ka(e,`kd-${Xi(t.table)}-${Xi(c.name)}`),p=c.required?" required":"",u=`<label for="${E(d)}">${P(ze(c.name))}</label>`;if(c.relation!==void 0)return`<div class="kd-field">${u}<select id="${E(d)}" name="${E(c.name)}" data-field="${E(c.name)}" data-kelik-relation="${E(c.relation)}"${p}><option value="">${P(Se.choose)}</option></select></div>`;if(c.type==="CHOICE"&&c.choices&&c.choices.length>0){let b=c.choices.map(m=>`<option value="${E(m)}">${P(m)}</option>`).join("");return`<div class="kd-field">${u}<select id="${E(d)}" name="${E(c.name)}" data-field="${E(c.name)}"${p}>${b}</select></div>`}if(c.type==="BOOL")return`<div class="kd-field">${u}<input id="${E(d)}" name="${E(c.name)}" data-field="${E(c.name)}" type="checkbox"></div>`;let f=c.type==="EMAIL"?"email":c.type==="TEL"?"tel":c.type==="NUMBER"||c.type==="MONEY"?"number":c.type==="DATE"?"date":c.type==="PASSWORD"?"password":c.type==="URL"||c.type==="IMAGE"?"url":"text",h=c.type==="MONEY"?' step="0.01"':"";return`<div class="kd-field">${u}<input id="${E(d)}" name="${E(c.name)}" data-field="${E(c.name)}" type="${f}"${h}${p}></div>`}).join("");return`<section class="kelik-data" data-kelik-table="${E(t.table)}" data-kelik-view="form" data-kelik-submit="${o}"${s}><h2>${P(r)}</h2><p class="kd-note">${P(a)}</p><form class="kd-form">${l}<button type="submit" class="kd-btn kd-primary">${P(Vn(t))}</button></form><p class="kd-status" role="status"></p></section>`}function Kc(t,e){let n=t.props.map(r=>` data-param-${E(r.name.toLowerCase())}="${E(String(r.value))}"`).join("");return`<p class="kelik-call"><button type="button" class="kd-btn kd-primary" data-kelik-call="${E(t.action)}"${n}>${P(Xn(t))}</button><span class="kd-status" role="status"></span></p>`}function Hc(t,e){let n=t.props.find(l=>l.name==="LINK"),r=t.props.find(l=>l.name==="AMOUNT"),i=t.props.find(l=>l.name==="ORDER"),a=e.payments,s=typeof n?.value=="string"&&n.value!==""?n.value:a[0]?.links.find(l=>l.amount==="")?.url??a[0]?.links[0]?.url??"#",o=(typeof n?.value=="string"&&n.value!==""?` data-kelik-pay-link="${E(n.value)}"`:"")+(typeof r?.value=="string"?` data-kelik-pay-amount="${E(r.value)}"`:"")+(typeof i?.value=="string"?` data-kelik-pay-order="${E(i.value)}"`:"");return`<p class="kelik-pay"><a class="kd-btn kd-primary" data-kelik-pay href="${E(s)}"${o}>${P(Jn(t))}</a><span class="kd-status" role="status" data-kelik-pay-status></span></p>`}function Sa(t,e,n){let r="",i=[],a=()=>{if(i.length===0)return;let s=!n.hasMain&&!n.mainDone?' id="k-main" tabindex="-1"':"";s&&(n.mainDone=!0),r+=`<div class="wrap"${s}>${i.map(o=>Me(o,e,n,!1)).join("")}</div>`,i=[]};for(let s of t)s.kind==="Container"&&(s.tag==="HEADER"||s.tag==="SECTION"||s.tag==="FOOTER"||s.tag==="MAIN")?(a(),r+=Me(s,e,n,!0)):i.push(s);return a(),r}function Gc(t){if(!t.accents||t.accents.length===0)return P(t.text).replace(/\n/g,"<br>");let e="",n=0;for(let r of t.accents){let i=t.text.indexOf(r.text,n);if(i<0)continue;e+=P(t.text.slice(n,i));let a=r.color.trim(),s=/^#[0-9a-fA-F]{3,8}$/.test(a)||/^(rgb|rgba|hsl|hsla)\([0-9.,%\s/]+\)$/.test(a)||/^[a-zA-Z]+$/.test(a),o=/^linear-gradient\(/i.test(a)&&/^[0-9a-zA-Z#.,%\s()/-]+$/.test(a)?a:null,l=r.weight&&/^(bold|normal|[0-9]{3})$/.test(r.weight.trim())?`font-weight:${r.weight.trim()}`:"font-weight:inherit",c=o?`<span style="background:${E(o)};-webkit-background-clip:text;background-clip:text;color:transparent;font-size:inherit;${l};line-height:inherit">${P(r.text)}</span>`:s?`<span style="color:${E(a)};font-size:inherit;${l};line-height:inherit">${P(r.text)}</span>`:P(r.text);e+=r.link?`<a href="${E(We(r.link))}">${c}</a>`:c,n=i+r.text.length}return e+=P(t.text.slice(n)),e.replace(/\n/g,"<br>")}var qc='<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>';function jc(t){return t.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/'/g,"&#39;")}function zi(t){let e=t.trim();return/^#[0-9a-fA-F]{3,8}$/.test(e)||/^(rgb|rgba|hsl|hsla)\([0-9.,%\s/]+\)$/.test(e)||/^[a-zA-Z]+$/.test(e)?e:null}function Wc(t,e){if(!t.startsWith("<"))return t;let n=t.indexOf(">");if(n<0)return t;let r=t.slice(0,n);if(r.includes("data-reveal="))return t;let i=' data-reveal="slide" data-fx-reveal="1"';if(e>0){let a=r.indexOf('style="');if(a>=0){let s=r.indexOf('"',a+7);return`${t.slice(0,s)};transition-delay:${e}ms${t.slice(s,n)}${i}${t.slice(n)}`}i+=` style="transition-delay:${e}ms"`}return`${t.slice(0,n)}${i}${t.slice(n)}`}function Yc(t,e){let n=mt.has(t.tag)?ct(t):{},r=mt.has(t.tag)?Ds(t):[],i=n.parallax?e?"bg":n.gradient?"gradient":n.particles?"particles":null:null,a="";if(n.gradient){let l=zi(n.gradient.from),c=zi(n.gradient.to);l!==null&&c!==null&&(a+=`<div class="k-fx-grad${i==="gradient"?" k-fx-layer":""}" aria-hidden="true" style="background-image:linear-gradient(${n.gradient.angle}deg,${l},${c})"></div>`)}if(n.particles){let l=JSON.stringify({n:n.particles.count,c:zi(n.particles.color)??"#6E9BFF",s:Pr[n.particles.speed],...n.particles.linked?{l:1}:{}});a+=`<canvas class="k-fx-canvas${i==="particles"?" k-fx-layer":""}" aria-hidden="true" data-fx-particles='${jc(l)}'></canvas>`}let s=n.reveal?new Set(gt(t)):null,o=0;return{attrs:(r.length>0?` data-kelik-fx="${r.join(" ")}"`:"")+(n.parallax?` data-kelik-parallax="${n.parallax.depth}"`:""),layers:a,host:!!(n.particles||n.gradient||n.parallax),bgParallax:i==="bg",child:(l,c)=>{if(s===null||!s.has(l))return c;let d=(n.reveal?.stagger??0)*o;return o+=1,Wc(c,d)}}}function va(t,e,n,r){let i=o=>{if(o.kind==="Effect")return"";let l=Me(o,e,n,!1);return r?r(o,l):l};if(!t.children.some(o=>o.kind==="Container"&&o.tag==="NAV"))return t.children.map(i).join("");n.toggle=(n.toggle??0)+1;let s=`k-mnav-${n.toggle}`;return t.children.map(o=>{if(o.kind==="Container"&&o.tag==="NAV"){let l=ut(o.props??[],o.tag),c=I(o.props??[],"ARIA"),d=o.children.map(u=>Me(u,e,n,!1)).join(""),p=`<nav class="k-mnav"${c?` aria-label="${E(c)}"`:""}${l}>${d}</nav>`;return r&&(p=r(o,p)),`<input type="checkbox" id="${s}" class="k-tgl"><label for="${s}" class="k-mnav-b" aria-label="Menu">${qc}</label>${p}`}return i(o)}).join("")}var _c=new Set(["PAGE","HEAD","STYLE","BODY","SCRIPT","H1","H2","H3","P","TEXT","ITEM","CODE","CELL","HEADER","NAV","MAIN","SECTION","FOOTER","DIV","LIST","TABLE","SIDEBAR","ROW","COLUMNS","CAROUSEL","CALLBAR","IMAGE","LINK","BUTTON","INPUT","VIDEO","FORM","SLIDE","END","ACCENT","TITLE","HIGHLIGHT","TRUE","FALSE"]);function Vc(t){let e=/(\/\/.*$)|("(?:[^"\\]|\\.)*")|\b([A-Z][A-Z0-9]*)\b|(\b[0-9]+(?:\.[0-9]+)?\b)/gm,n="",r=0,i;for(;(i=e.exec(t))!==null;){n+=P(t.slice(r,i.index));let a=i[1]?"tk-c":i[2]?"tk-s":i[3]?_c.has(i[3])?"tk-k":"":"tk-n";n+=a?`<span class="${a}">${P(i[0])}</span>`:P(i[0]),r=i.index+i[0].length}return n+=P(t.slice(r)),n}function Me(t,e,n,r=!1){switch(t.kind){case"Leaf":{if(t.tag==="CODE"){let l=t.highlight?Vc(t.text):P(t.text),c=t.props??[],d=ut(c,t.tag),p=Be(t,c,n);return t.codeTitle!==void 0?`<div${Be(t,c,n,["codewin"])}${d}><div class="codebar"><span class="cdot" aria-hidden="true"></span><span class="cdot" aria-hidden="true"></span><span class="cdot" aria-hidden="true"></span><span class="codetitle">${P(t.codeTitle)}</span></div><pre><code>${l}</code></pre></div>`:`<pre${p}${d}><code>${l}</code></pre>`}let i=Pc[t.tag],a=t.props??[],s=ut(a,t.tag),o=Be(t,a,n);return`<${i}${o}${s}>${Gc(t)}</${i}>`}case"Container":{let i=t.props??[],a=ut(i,t.tag),s=Ue(i,n);if(t.tag==="TABLE"){let m=t.children.filter(y=>y.kind==="Container"&&y.tag==="ROW");if(m.length>0){let y=m.map((x,g)=>{let T=g===0?"th":"td";return`<tr>${x.kind==="Container"?x.children.filter(C=>C.kind==="Leaf").map(C=>`<${T}>${P(C.kind==="Leaf"?C.text:"")}</${T}>`).join(""):""}</tr>`}).join("");return`<table${a}${s}>${y}</table>`}}if(t.tag==="COLUMNS"){let m=Math.max(1,t.children.length),y=I(i,"GAP")??zt(n,"COLUMNS","GAP")??"24px",g=I(i,"RATIOS")!==void 0?`gap:${Re(y)?y.trim():"24px"}`:`grid-template-columns:repeat(${m},1fr);gap:${Re(y)?y.trim():"24px"}`,T=a?a.slice(8,-1):"",L=` style="${E(T?`${g};${T}`:g)}"`,C=t.children.map(R=>R.kind==="Container"&&(R.tag==="DIV"||R.tag==="SECTION")?Me(R,e,n,!1):`<div>${Me(R,e,n,!1)}</div>`).join(""),O=R=>R.kind==="Container"&&(R.props??[]).some(G=>["BACKGROUND","BORDER","SHADOW","BACKGROUNDIMAGE"].includes(G.name.toUpperCase())),$=R=>R.kind==="Container"&&(R.props??[]).some(G=>G.name.toUpperCase()==="WIDTH"&&typeof G.value=="string"&&/px$/.test(G.value.trim())),H=t.children.length>=2&&t.children.every($)?"cols cols-flow":t.children.length===4&&!t.children.some(O)?"cols cols-2m":"cols";return`<div${Be(t,i,n,H.split(" "))}${L}${s}>${C}</div>`}if(t.tag==="CAROUSEL"){let m=t.children.filter(R=>R.kind==="Slide"),y=I(i,"HEIGHT")??zt(n,"CAROUSEL","HEIGHT")??"380px",x=Re(y)?y.trim():"380px",g=I(i,"VISIBLE")??zt(n,"CAROUSEL","VISIBLE")??"1",T=Math.min(4,Math.max(1,parseInt(g,10)||1)),L=m.some(R=>I(R.props,"NAME")!==void 0),C=m.map((R,G)=>{let ee=We(I(R.props,"SOURCE")??""),F=I(R.props,"ALT")??"",oe=I(R.props,"CAPTION")??"",X=oe.indexOf(" \u2014 "),S=oe?X>=0?`<figcaption><strong>${P(oe.slice(0,X))}</strong>${P(oe.slice(X))}</figcaption>`:`<figcaption>${P(oe)}</figcaption>`:"";if(L){let U=I(R.props,"NAME")??"",j=I(R.props,"RESULT")??"",ce=I(R.props,"DATE")??"",J=I(R.props,"TAG")??"";S='<figcaption style="padding:16px 18px 18px">'+(U?`<p class="car-name">${P(U)}</p>`:"")+(j?`<p class="car-result">${P(j)}</p>`:"")+(ce||J?`<p class="car-meta"><span>${P(ce)}</span>${J?`<span class="car-tag">${P(J)}</span>`:""}</p>`:"")+"</figcaption>"}let D=L?"":` style="height:${E(x)};object-fit:cover;width:100%"`;return`<figure><img src="${E(ee)}" alt="${E(F)}" loading="${G<T?"eager":"lazy"}" decoding="${G<T?"sync":"async"}"${ui(n,ee)}${D}>${S}</figure>`}).join(""),O=m.map((R,G)=>`<button type="button" class="car-dot${G===0?" active":""}" data-i="${G}" aria-label="Slide ${G+1}"></button>`).join(""),$=a?a.slice(8,-1):"",H=` style="--pv:${T}${$?`;${$}`:""}"`;return`<div${Be(t,i,n,["car"])} data-car${H}${s}><div class="car-track">${C}</div><div class="car-ctl"><button type="button" class="car-prev" aria-label="Previous slides"><span aria-hidden="true">\u2039</span></button><div class="car-dots">${O}</div><button type="button" class="car-next" aria-label="Next slides"><span aria-hidden="true">\u203A</span></button></div></div>`}if(t.tag==="MAIN"){let m=I(i,"ID")?"":' id="k-main" tabindex="-1"';return n.mainDone=!0,`<main${a}${s}${m}>${Sa(t.children,e,n)}</main>`}if(t.tag==="CALLBAR"){let m=t.children.map(y=>Me(y,e,n,!1)).join("");return`<nav class="callbar" aria-label="Quick contact"${a}${s}>${m}</nav>`}if(t.tag==="SIDEBAR"){n.toggle=(n.toggle??0)+1;let m=`k-sb-${n.toggle}`,y=t.children.map(x=>Me(x,e,n,!1)).join("");return`<aside${a}${s}><input type="checkbox" id="${m}" class="k-tgl"><label for="${m}" class="k-sb-b" aria-label="Chapters"><span aria-hidden="true">Chapters \u25BE</span></label><div class="sb-links">${y}</div></aside>`}let o=Dc[t.tag],l=Uc(n,t.tag,i),c=l!==null||I(i,"BACKGROUND")!==void 0||zt(n,t.tag,"BACKGROUND")!==void 0,d=t.tag==="HEADER"||t.tag==="SECTION"||t.tag==="FOOTER",p=Yc(t,l!==null),u=p.bgParallax?"k-bg k-fx-layer":"k-bg";if(r&&d){let m=[c?"band":"",l?"k-bgsec":"",p.host?"k-fx-host":""].filter(Boolean),y=l?`<img class="${u}" src="${E(l.src)}" alt="${E(l.alt)}"${ui(n,l.src)}>${l.overlay?`<span class="k-ov" style="background:${E(l.overlay)}"></span>`:""}`:"",x=va(t,e,n,p.child);return`<${o}${Be(t,i,n,m)}${a}${s}${p.attrs}>${p.layers}${y}<div class="wrap">${x}</div></${o}>`}let f=t.tag==="HEADER"?va(t,e,n,p.child):t.children.map(m=>m.kind==="Effect"?"":p.child(m,Me(m,e,n,!1))).join("");if(l){let m=`<img class="${u}" src="${E(l.src)}" alt="${E(l.alt)}"${ui(n,l.src)}>${l.overlay?`<span class="k-ov" style="background:${E(l.overlay)}"></span>`:""}`;return`<${o}${Be(t,i,n,p.host?["k-bgsec","k-fx-host"]:["k-bgsec"])}${a}${s}${p.attrs}>${p.layers}${m}<div style="position:relative">${f}</div></${o}>`}if(p.host)return`<${o}${Be(t,i,n,["k-fx-host"])}${a}${s}${p.attrs}>${p.layers}<div style="position:relative">${f}</div></${o}>`;let b=t.children.some(m=>"props"in m&&I(m.props??[],"ANCHOR")!==void 0)?a?` style="${E(`${a.slice(8,-1)};position:relative`)}"`:' style="position:relative"':a;return`<${o}${Be(t,i,n)}${b}${s}${p.attrs}>${f}</${o}>`}case"Form":{let i=t.title?`<h2>${P(t.title)}</h2>`:"",a=n.formCols;n.formCols=(I(t.props??[],"COLUMNS")??"").trim()==="2"?2:1;let s=t.children.map(h=>Me(h,!0,n,!1)).join("");n.formCols=a,n.formCount=(n.formCount??0)+1;let o=n.formCount===1?"contact":`contact-${n.formCount}`,l=nr(t),c=n.genClasses?.get(t)?.name,d=` class="kelik-form${c?` ${c}`:""}" id="${o}" data-kelik-form`;if(l.taintMode){let h=l.destinations[0]?.endpoint??l.endpoint;d+=' method="post"',h&&(d+=` data-endpoint="${E(h)}"`);let b=sa(l);b&&(d+=` data-destinations="${E(b)}"`)}else l.endpoint&&(d+=` method="post" action="${E(l.endpoint)}" data-endpoint="${E(l.endpoint)}"`);d+=` data-configured="${l.configured?"1":"0"}"`,l.key&&(d+=` data-key="${E(l.key)}"`),l.subject&&(d+=` data-subject="${E(l.subject)}"`),d+=` data-success="${E(l.success)}" data-error="${E(l.error)}"`;let p=`<input type="checkbox" name="${tr}" class="kelik-honey" tabindex="-1" autocomplete="off" aria-hidden="true" style="display:none">`,u=l.web3forms&&l.key?`<input type="hidden" name="access_key" value="${E(l.key)}">`+(l.subject?`<input type="hidden" name="subject" value="${E(l.subject)}">`:""):"";return`<form${d}>${i}${s}${p}${u}<p class="kelik-form-status" role="status" aria-live="polite"></p></form>`}case"Plugin":{let i=fi(n.registry,t);if(!i)return"";let a=i.renderHtml(t,ar),s=t.children.map(o=>Me(o,e,n,!1)).join("");return a+s}case"DataTable":case"DataForm":case"DataStats":return Fc(t,n);case"Call":return Kc(t,n);case"PayButton":return Hc(t,n);case"Tabs":return zc(t,e,n);case"Playground":return Xc(t,n);case"Accordion":return Jc(t,e,n);case"Modal":return Zc(t,e,n);case"Countdown":return Qc(t,n);case"OpenHours":return ed(t,n);case"Include":case"Slot":case"Pages":return"";case"Effect":return"";default:return t.kind==="Image"||t.kind==="Link"||t.kind==="Button"||t.kind==="Input"||t.kind==="Video"||t.kind==="Slide"?Mc(t,e,n):""}}function zc(t,e,n){n.tabsCount=(n.tabsCount??0)+1;let r=I(t.props,"ID")??jt("tabs",n.tabsCount),i=parseInt(I(t.props,"ACTIVE")??"1",10),a=Number.isInteger(i)?Math.min(t.tabs.length,Math.max(1,i))-1:0,s=ut(t.props,"TABS"),o=t.tabs.map((c,d)=>{let p=d===a;return`<button type="button" role="tab" id="${E(r)}-tab-${d}" aria-selected="${p?"true":"false"}" aria-controls="${E(r)}-panel-${d}" tabindex="${p?"0":"-1"}">${P(c.label)}</button>`}).join(""),l=t.tabs.map((c,d)=>{let p=c.children.map(u=>Me(u,e,n,!1)).join("");return`<div role="tabpanel" id="${E(r)}-panel-${d}" aria-labelledby="${E(r)}-tab-${d}" tabindex="0"${d===a?"":" hidden"}>${p}</div>`}).join("");return`<div data-kelik-tabs id="${E(r)}"${s}${Ue(t.props.filter(c=>c.name.toUpperCase()!=="ID"),n)}><div class="k-tablist" role="tablist">${o}</div>${l}</div>`}function Xc(t,e){e.pgCount=(e.pgCount??0)+1;let n=I(t.props,"ID")??jt("pg",e.pgCount),r=We(I(t.props,"COMPILER")??"kelik-compiler.js"),i=I(t.props,"HEIGHT")??"420px",a=/^[0-9]+px$/.test(i.trim())?i.trim():"420px",s=ut(t.props.filter(d=>!["HEIGHT","COMPILER"].includes(d.name.toUpperCase())),"PLAYGROUND"),o=JSON.stringify(t.presets.map(d=>({label:d.label,code:d.code}))).replace(/</g,"\\u003c"),l=t.presets.map((d,p)=>`<button type="button" class="k-pg-preset" data-pg-preset="${p}" aria-pressed="${p===0?"true":"false"}">${P(d.label)}</button>`).join(""),c=t.presets[0]?.code??"";return`<div data-kelik-playground id="${E(n)}"${s}${Ue(t.props.filter(d=>d.name.toUpperCase()!=="ID"),e)}><div class="k-pg-presets" role="group" aria-label="Playground presets">${l}</div><div class="k-pg-grid"><div class="k-pg-pane"><label for="${E(n)}-src">Kelik source</label><textarea id="${E(n)}-src" class="k-pg-src" spellcheck="false" rows="16">${P(c)}</textarea></div><div class="k-pg-pane"><span class="k-pg-label" id="${E(n)}-out-label">Compiled output</span><iframe class="k-pg-out" title="Compiled output" aria-labelledby="${E(n)}-out-label" style="height:${a}" sandbox="allow-scripts"></iframe></div></div><div class="k-pg-bar"><label>Target <select class="k-pg-target"><option value="html">HTML target</option><option value="canvas">Canvas target</option></select></label><span class="k-pg-status" role="status" aria-live="polite">Loading the Kelik compiler\u2026</span><button type="button" class="k-pg-download">Download .kelik</button><button type="button" class="k-pg-share">Copy share link</button></div><div class="k-pg-diags" aria-live="polite"></div><script type="application/json" class="k-pg-data">${o}<\/script><script src="${E(r)}" defer><\/script></div>`}function Jc(t,e,n){n.accCount=(n.accCount??0)+1;let r=I(t.props,"ID")??jt("accordion",n.accCount),i=Vt(t.props,"MULTI"),a=parseInt(I(t.props,"OPEN")??"0",10),s=Number.isInteger(a)&&a>=1?a-1:-1,o=ut(t.props,"ACCORDION"),l=t.items.map((c,d)=>{let p=d===s,u=c.children.map(f=>Me(f,e,n,!1)).join("");return`<div class="k-acc-item"><button type="button" data-kelik-acc-head id="${E(r)}-head-${d}" aria-expanded="${p?"true":"false"}" aria-controls="${E(r)}-panel-${d}">${P(c.title)}</button><div class="k-acc-panel" id="${E(r)}-panel-${d}" role="region" aria-labelledby="${E(r)}-head-${d}"${p?"":" hidden"}>${u}</div></div>`}).join("");return`<div data-kelik-acc data-multi="${i?"1":"0"}" id="${E(r)}"${o}${Ue(t.props.filter(c=>c.name.toUpperCase()!=="ID"),n)}>${l}</div>`}function Zc(t,e,n){let r=I(t.props,"TITLE")??t.id,i=I(t.props,"CLOSE")??"Close",a=ut(t.props,"MODAL"),s=t.children.map(o=>Me(o,e,n,!1)).join("");return`<dialog data-kelik-modal id="${E(t.id)}" aria-label="${E(r)}"${a}><h2>${P(r)}</h2>${s}<button type="button" class="k-modal-close" data-kelik-onclick="CLOSE:${E(t.id)}">${P(i)}</button></dialog>`}function Qc(t,e){let n=I(t.props,"LABEL")??"",r=I(t.props,"DONE")??"Countdown finished",i=qt(t.target),a=i===null?t.target:Hn(i),s=n?`${n} ${a}`:a,o=ut(t.props,"COUNTDOWN");return`<p data-countdown="${E(t.target)}" data-label="${E(n)}" data-done="${E(r)}" role="timer"${o}${Ue(t.props,e)}>${P(s)}</p>`}function ed(t,e){let n=I(t.props,"HOURS")??"",r=I(t.props,"OPEN")??"Open now",i=I(t.props,"CLOSED")??"Closed",a=ut(t.props,"OPENHOURS");return`<p><span class="k-hours-badge" data-hours="${E(n)}" data-open="${E(r)}" data-closed="${E(i)}"${a}${Ue(t.props,e)}>Opening hours: ${P(n)}</span></p>`}function td(t,e,n){let r=[],i=new Map;for(let s of t.page?.style?.rules??[])i.set(s.selector.toUpperCase(),s.props);let a=s=>{switch(s.kind){case"Leaf":s.tag==="CODE"&&s.codeTitle&&r.push(s.codeTitle),r.push(s.text);return;case"Container":{let o=s.props??[];if((I(o,"BACKGROUNDIMAGE")??I(i.get(s.tag)??[],"BACKGROUNDIMAGE"))&&r.push(I(o,"BGALT")??I(i.get(s.tag)??[],"BGALT")??""),s.tag==="CAROUSEL"){let c=s.children.filter(p=>p.kind==="Slide");if(c.some(p=>I(p.props,"NAME")!==void 0)){for(let p of c){let u=p.props;r.push(I(u,"ALT")??"");for(let f of["NAME","RESULT","DATE","TAG"]){let h=I(u,f);h&&r.push(h)}}return}}if(s.tag==="TABLE"){let c=s.children.filter(d=>d.kind==="Container"&&d.tag==="ROW");if(c.length>0){for(let d of c)if(d.kind==="Container")for(let p of d.children)p.kind==="Leaf"&&r.push(p.text);return}}for(let c of s.children)a(c);return}case"Form":s.title&&r.push(s.title);for(let o of s.children)a(o);return;case"Plugin":{let o=fi(e,s);o&&r.push(...At(o.renderHtml(s,ar)));for(let l of s.children)a(l);return}case"Image":r.push(I(s.props,"ALT")??"");return;case"Slide":{r.push(I(s.props,"ALT")??"");let o=I(s.props,"CAPTION");o&&r.push(o);return}case"Link":r.push(I(s.props,"TEXT")??s.text??I(s.props,"URL")??"Link");return;case"Button":r.push(I(s.props,"TEXT")??s.text??"Button");return;case"Input":{if(r.push(I(s.props,"NAME")??"field"),(I(s.props,"TYPE")??"").trim().toUpperCase()==="SELECT"){let o=I(s.props,"PLACEHOLDER");o&&r.push(o);for(let l of(I(s.props,"OPTIONS")??"").split("|").map(c=>c.trim()).filter(Boolean))r.push(l)}return}case"Video":return;case"DataTable":case"DataForm":case"DataStats":{let o=Zn(t.page?yt(t.page):[]);r.push(...zn(s,o.get(s.table)));return}case"Call":r.push(Xn(s));return;case"PayButton":r.push(Jn(s));return;case"Tabs":{for(let o of s.tabs)r.push(o.label);for(let o of s.tabs)for(let l of o.children)a(l);return}case"Playground":{for(let o of s.presets)r.push(o.label);r.push("Kelik source"),r.push(s.presets[0]?.code??""),r.push("Compiled output"),r.push("Target"),r.push("HTML target"),r.push("Canvas target"),r.push("Loading the Kelik compiler\u2026"),r.push("Download .kelik"),r.push("Copy share link");return}case"Accordion":{for(let o of s.items){r.push(o.title);for(let l of o.children)a(l)}return}case"Modal":{r.push(I(s.props,"TITLE")??s.id);for(let o of s.children)a(o);r.push(I(s.props,"CLOSE")??"Close");return}case"Countdown":{let o=I(s.props,"LABEL")??"",l=qt(s.target),c=l===null?s.target:Hn(l);r.push(o?`${o} ${c}`:c);return}case"OpenHours":{r.push(`Opening hours: ${I(s.props,"HOURS")??""}`);return}}};r.push("Skip to content");for(let s of t.page?.body?.children??[])a(s);return n&&r.push(n),r}function nd(t,e,n,r,i={}){let a=t.page,s=a?.head?.props??[],o=I(s,"TITLE")??a?.name??"Kelik Website",l=Rc(I(s,"LANGUAGE")),c=I(s,"DESCRIPTION"),d=I(s,"AUTHOR"),p=`<!DOCTYPE html><html lang="${l}"><head>`;p+='<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">',p+=`<title>${P(o)}</title>`,c&&(p+=`<meta name="description" content="${E(c)}">`),d&&(p+=`<meta name="author" content="${E(d)}">`),p+=li(t,o,c),p+=dn(i.proofJson??""),p+=cn(i.proofJson??"");let u=rr(t);u&&(p+=ci(u));let f=ir(t);f&&(p+=`<script type="application/ld+json">${f.json}<\/script>`);let h=Ji(t),b=Kr(h);b&&(p+=`<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="${E(b)}">`);for(let H of Gr(h))p+=`<link rel="preload" href="${E(We(H))}" as="font" type="font/woff2" crossorigin>`;let m=Hr(h),y=m?m+e:e;y&&(p+=`<style>${y}</style>`),p+="</head><body>";let x=new Map;for(let H of a?.style?.rules??[])x.set(H.selector.toUpperCase(),H.props);let g={usedIds:new Set,registry:r,rules:x,data:Zn(a?yt(a):[]),payments:a?Nt(a):[],ix:_e(t),assets:i.assets,genClasses:Vi(t),classBgs:(()=>{let H=new Set,R=t.page?.styles?.classes??[],G=new Map(R.map(F=>[F.name,F])),ee=(F,oe)=>{if(oe.has(F))return!1;let X=G.get(F);return X?X.props.some(S=>S.name.toUpperCase()==="BACKGROUND")?!0:X.extends?ee(X.extends,new Set([...oe,F])):!1:!1};for(let F of R)ee(F.name,new Set)&&H.add(F.name);return H})(),hasMain:!1},T=a?.body?.children??[];se(T,H=>{H.kind==="Container"&&H.tag==="MAIN"&&(g.hasMain=!0)});let L;se(T,H=>{H.kind==="Container"&&H.tag==="MAIN"&&L===void 0&&(L=I(H.props??[],"ID"))});let O=`<a class="k-skip" href="#${E(L??"k-main")}">Skip to content</a>`;O+=Sa(T,!1,g),i.badgeText&&(O+=`<footer class="kelik-badge"><a href="${ht}">${P(i.badgeText)}</a></footer>`),p+=O;let $=a?Ot(a):null;return $&&(p+=Qn($)),n&&(p+=`<script>${n}<\/script>`),p+="</body></html>",{doc:p,body:O}}function Zi(t,e){let n=[],r=new Map;for(let s of t.page?.style?.rules??[])r.set(s.selector.toUpperCase(),s.props);se(t.page?.body?.children??[],s=>{if(s.kind==="Image"||s.kind==="Slide"){let o=I(s.props,"SOURCE")??I(s.props,"SRC");o&&n.push(We(o))}if(s.kind==="Container"){let o=I(s.props??[],"BACKGROUNDIMAGE")??I(r.get(s.tag)??[],"BACKGROUNDIMAGE");o&&n.push(We(o))}});let i=[...new Set(n)];return{images:n.filter(s=>(e.assets[s]?.variants.length??0)>0).length,bytes:pi(e,i)}}function Ea(t,e,n,r,i,a,s){let o=ln(t);return Ir({target:"html",budgetBytes:i!==void 0?i:an(t),requestBudgetLimit:s!==void 0?s:on(t),budgetRelaxed:o.bytes,requestBudgetRelaxed:o.requests,badge:kr(t),build:(l,c)=>{let{doc:d,body:p}=nd(t,e,n,r,{badgeText:l,proofJson:c,assets:a});return{doc:d,visibleTokens:td(t,r,l),mirrorTokens:At(p),contrast:wr(e,p),tapTargets:Cr(e,p),a11yFragment:p,resourceUrls:Ft(p),data:t.page&&(t.page.data.length>0||t.page.payments.length>0)?ni(yt(t.page),{actions:hn(t.page),payments:Nt(t.page),functions:mn(t.page),triggers:gn(t.page),schedules:bn(t.page),apis:yn(t.page)}):void 0,forms:oi(t),integrations:di(t),interactions:Mr(_e(t)),effects:Dr(Ct(t)),assets:a?Zi(t,a):void 0,parts:{css:e?be(`<style>${e}</style>`):0,js:n?be(`<script>${n}<\/script>`):0,body:be(p),...t.page&&Ot(t.page)?{data:be(Qn(Ot(t.page)))}:{}}}}})}function wa(t){return(t?.page?.head?w(t.page.head.props,"EDIT"):void 0)?.value===!0}function rd(t){let e=[t.charCodeAt(0)===65279?1:0];for(let n=e[0];n<t.length;n+=1){let r=t.charAt(n);r==="\r"?(t.charAt(n+1)===`
`&&(n+=1),e.push(n+1)):r===`
`&&e.push(n+1)}return e}function id(t,e){let n=rd(t),r=(i,a)=>(n[Math.min(Math.max(i-1,0),n.length-1)]??0)+Math.max(0,a-1);return{start:r(e.line,e.column),end:r(e.endLine,e.endColumn)}}function Ta(t,e,n,r,i){let{start:a,end:s}=id(n,r);return{id:t,kind:e,start:a,end:s,line:r.line,column:r.column,endLine:r.endLine,endColumn:r.endColumn,text:i}}var La=`function kEsc(s){return String(s).replace(/\\r\\n?/g,'\\n').replace(/\\\\/g,'\\\\\\\\').replace(/"/g,'\\\\"').replace(/\\n/g,'\\\\n')}
function kApply(src,sp,txt){var lit='"'+kEsc(txt)+'"';return [src.slice(0,sp.start)+lit+src.slice(sp.end),lit.length-(sp.end-sp.start),sp.start+lit.length]}`;function A(t,e){let n=t.find(r=>r.name.toUpperCase()===e);if(n)return typeof n.value=="string"?n.value:void 0}function lr(t,e){let n=t.find(r=>r.name.toUpperCase()===e);return n?n.value===!0?!0:typeof n.value=="string"&&n.value.trim().toUpperCase()==="TRUE":!1}function et(t){let e=t.trim();return/^(javascript|vbscript)\s*:/i.test(e)||/^data\s*:\s*text\/html/i.test(e)?"#":e}var sd={english:"en",urdu:"ur",arabic:"ar",german:"de",spanish:"es",french:"fr"};function ad(t){if(!t)return"en";let e=t.trim().toLowerCase(),n=sd[e];return n||(/^[a-z]{2}$/.test(e)?e:"en")}function ue(t,e){if(!t)return e;let n=t.trim();return/^#[0-9a-fA-F]{3,8}$/.test(n)||/^(rgb|rgba|hsl|hsla)\([0-9.,%\s/]+\)$/.test(n)||/^[a-zA-Z]+$/.test(n)?n:e}function kt(t,e){if(!t)return e;let n=t.trim();if(/^linear-gradient\([0-9a-zA-Z#.,%\s()/-]+\)$/.test(n))return n;if(/^(linear|radial)-gradient\(/.test(n)&&/^[0-9a-zA-Z#.,%\s()/-]+$/.test(n)){let r=0,i=!0;for(let a of n)a==="("?r++:a===")"&&r--,r<0&&(i=!1);if(i&&r===0)return n}return ue(n,e)}function V(t,e){if(!t)return e;let n=parseFloat(t);return Number.isFinite(n)&&n>0?n:e}function we(t,e){if(!t)return e;let n=parseFloat(t);return Number.isFinite(n)?n:e}function cr(t){if(!t)return{px:0,em:0};let e=t.trim().toLowerCase(),n=parseFloat(e);return Number.isFinite(n)?e.endsWith("rem")?{px:n*16,em:0}:e.endsWith("em")?{px:0,em:n}:{px:n,em:0}:{px:0,em:0}}function is(t){if(!t)return;let e=/^clamp\(\s*([0-9.]+)px\s*,\s*([0-9.]+)vw\s*,\s*([0-9.]+)px\s*\)$/i.exec(t.trim());if(e)return[parseFloat(e[1]),parseFloat(e[2]),parseFloat(e[3])]}function dr(t){if(!t)return;let e=t.trim();if(/^-?[0-9.]+(px)?\s+-?[0-9.]+(px)?\s+[0-9.]+(px)?(\s+-?[0-9.]+(px)?)?\s+(#[0-9a-fA-F]{3,8}|rgba?\([0-9.,%\s/]+\)|hsla?\([0-9.,%\s/]+\)|[a-zA-Z]+)$/.test(e))return e}function kn(t,e){if(!t)return e;let n=parseFloat(t);return!Number.isFinite(n)||n<=0?e:t.trim().toLowerCase().endsWith("px")?n/16:n}function ss(t){let e=(t??"").trim().toLowerCase();return e==="uppercase"?1:e==="lowercase"?2:e==="capitalize"?3:0}function Rt(t,e){let n=(t??"").trim().toLowerCase();if(n==="bold")return 1;if(n==="normal")return 0;let r=parseInt(n,10);return Number.isFinite(r)&&r>=100&&r<=900?r:e?1:0}function Jt(t){let e="system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif";return t&&t.replace(/[^a-zA-Z0-9 ,'"-]/g,"").trim()||e}function as(t){let e=(t??"").trim().toLowerCase();return e==="center"||e==="right"?e:"left"}function Qi(t){return JSON.stringify(t).replace(/</g,"\\u003c").replace(/>/g,"\\u003e").replace(/&/g,"\\u0026").replace(/\u2028/g,"\\u2028").replace(/\u2029/g,"\\u2029")}function od(t,e){return{ix:_e(t),assets:e,tabs:0,acc:0}}var Ua={ix:{ids:[],clicks:[],hasTabs:!1,hasAccordion:!1,hasModal:!1,hasCountdown:!1,hasOpenHours:!1,hasReveal:!1,hasShowIf:!1,hasToggle:!1,hasCopy:!1,hasShare:!1,initiallyHidden:new Set,kinds:[],count:0},tabs:0,acc:0};function Ee(t,e,n){let r=A(e,"ID");r&&Kn(r)&&(t.id=r,n.ix.initiallyHidden.has(r)&&(t.hid=1));let i=A(e,"REVEAL")?.trim().toLowerCase();i&&Fn.includes(i)&&(t.rev=i);let a=A(e,"SHOWIF");if(a){let o=Gt(a);o&&(t.sif=[Ge(o.field),o.op,o.value])}let s=A(e,"ARIA");s&&(t.aria=s)}function ld(t,e){if(!mt.has(e.tag))return;let n=ct(e),r={};if(n.particles&&(r.p={n:n.particles.count,c:n.particles.color,s:Pr[n.particles.speed],...n.particles.linked?{l:1}:{}}),n.gradient&&(r.g={a:n.gradient.from,b:n.gradient.to,ang:n.gradient.angle}),n.parallax&&(r.px=n.parallax.depth),n.reveal&&(r.rv=n.reveal.stagger),Object.keys(r).length>0&&(t.fx=r),n.reveal){let i=new Set(gt(e)),a=0;e.children.forEach((s,o)=>{if(!i.has(s))return;let l=t.c[o];if(l===void 0||l.rev!==void 0)return;l.rev="slide",l.fxr=1;let c=Math.round((n.reveal?.stagger??0)*a*.25);c>0&&(l.rvd=c),a+=1})}}function cd(t,e){let n=e.assets?.assets[t];if(!n)return{};let r={};if(n.width>0&&(r.nw=n.width),n.height>0&&(r.nh=n.height),n.variants.length>0){let i=new Map;for(let a of n.variants)i.get(a.width)||i.set(a.width,a.src);for(let a of n.variants)a.format==="webp"&&i.set(a.width,a.src);r.vars=[...i.entries()].sort((a,s)=>a[0]-s[0]).map(([a,s])=>[s,a])}return r}function Sn(t,e,n){let r=cd(e,n);r.vars&&(t.vars=r.vars),r.nw!==void 0&&(t.nw=r.nw),r.nh!==void 0&&(t.nh=r.nh)}function Zt(t,e,n,r){if(!t||!n||n.file!==void 0)return;let i=t.spans.length;return t.spans.push(Ta(i,e,t.source,n,r)),i}function Aa(t){let e=new Map;for(let n of t)typeof n.value=="string"&&e.set(n.name.toUpperCase(),n.value);return e}function dd(t){let e=new Map;for(let a of t.page?.style?.rules??[])e.set(a.selector.toUpperCase(),a.props);let n=new Map;for(let a of t.page?.styles?.classes??[])n.has(a.name)||n.set(a.name,a);let r=new Map,i=(a,s)=>{let o=r.get(a);if(o)return o;let l=n.get(a);if(!l||s.has(a))return{base:new Map,variants:{}};s.add(a);let c=l.extends!==void 0?i(l.extends,s):{base:new Map,variants:{}},d=new Map(c.base);for(let[h,b]of Aa(l.props))d.set(h,b);let p={},u=["hover","active","focus","mobile","tablet"];for(let h of u){let b=new Map(c.variants[h]??[]),m=l.variants[h];if(m)for(let[y,x]of Aa(m.props))b.set(y,x);b.size>0&&(p[h]=b)}let f={base:d,variants:p};return r.set(a,f),f};for(let a of n.keys())i(a,new Set);return{rules:e,classes:r}}function Ma(t){let e=A(t,"CLASS");return e?e.split(/\s+/).filter(Boolean):[]}function pr(t,e){let n=new Map;for(let r of Ma(t)){let i=e.classes.get(r);if(i)for(let[a,s]of i.base)n.set(a,s)}return n}function Xt(t,e,n){let r=new Map;for(let i of Ma(t)){let s=e.classes.get(i)?.variants[n];if(s)for(let[o,l]of s)r.set(o,l)}return r}function or(t){if(t.size===0)return;let e=l=>t.get(l),n={},r=kt(e("BACKGROUND"),"");r&&(n.bg=r);let i=ue(e("COLOR"),"");i&&(n.fg=i);let a=e("BORDER");a&&/^[0-9a-zA-Z#.,%\s()/-]+$/.test(a.trim())&&(n.bd=a.trim());let s=dr(e("SHADOW"));s?n.shx=s:(e("SHADOW")??"").trim().toLowerCase()==="card"?n.shx="0 12px 34px rgba(0,0,0,0.35)":(e("SHADOW")??"").trim().toLowerCase()==="soft"&&(n.shx="0 6px 18px rgba(0,0,0,0.18)");let o=e("LIFT");return o!==void 0&&(n.lift=V(o,0)||void 0),(e("WIDTH")??"").trim().toLowerCase()==="full"&&(n.full=1),Object.keys(n).length>0?n:void 0}function En(t){if(!t)return;let e=t.trim().split(/\s+/).map(n=>we(n,NaN));if(!e.some(n=>!Number.isFinite(n))){if(e.length===1)return[e[0],e[0],e[0],e[0]];if(e.length===2)return[e[0],e[1],e[0],e[1]];if(e.length===3)return[e[0],e[1],e[2],e[1]];if(e.length>=4)return[e[0],e[1],e[2],e[3]]}}function pd(t){if(!t)return;let e=t.trim().toLowerCase();return e==="dark"?"rgba(0,0,0,0.45)":e==="light"?"rgba(255,255,255,0.55)":ue(t,"")||void 0}function es(t,e,n){let r=new Map;for(let p of n.rules.get(t)??[])typeof p.value=="string"&&r.set(p.name.toUpperCase(),p.value);for(let[p,u]of pr(e,n))r.set(p,u);for(let p of e)typeof p.value=="string"&&p.name.toUpperCase()!=="CLASS"&&r.set(p.name.toUpperCase(),p.value);let i={};Ca(i,p=>r.get(p));let a=p=>{let u=Xt(e,n,p);if(u.size===0)return;let f={};return Ca(f,h=>u.get(h)),Object.keys(f).length>0?f:void 0},s=a("hover");s&&(i.hov=s);let o=a("active");o&&(i.act=o);let l=a("focus");l&&(i.foc=l);let c=a("mobile");c&&(i.mob=c);let d=a("tablet");return d&&(i.tab=d),Object.keys(i).length>0?i:void 0}function Ca(t,e){let n=kt(e("BACKGROUND"),"");n&&(t.bg=n);let r=ue(e("COLOR"),"");r&&(t.fg=r);let i=En(e("PADDING"));i&&(t.pt=i[0],t.pr=i[1],t.pb=i[2],t.pl=i[3]);let a=e("RADIUS");if(a!==void 0){let Ke=a.trim().split(/\s+/);if(Ke.length===4){let Ye=Ke.map(co=>V(co,0));t.r4=[Ye[0],Ye[1],Ye[2],Ye[3]],t.rad=Ye[0]}else t.rad=V(a,0)}let s=e("BORDER");s&&/^[0-9a-zA-Z#.,%\s()/-]+$/.test(s.trim())&&(t.bd=s.trim());let o=(e("SHADOW")??"").trim().toLowerCase();o==="card"?t.sh=1:o==="soft"&&(t.sh=2);let l=dr(e("SHADOW"));l&&(t.shx=l);let c=En(e("MARGIN")),d=e("MARGINTOP")!==void 0?we(e("MARGINTOP"),0):c?.[0],p=e("MARGINBOTTOM")!==void 0?we(e("MARGINBOTTOM"),0):c?.[2];d!==void 0&&(t.mt=d),p!==void 0&&(t.mb=p);let u=e("BACKGROUNDIMAGE");if(u){t.img=et(u);let Ke=pd(e("OVERLAY"));Ke&&(t.ov=Ke);let Ye=e("BGALT");Ye!==void 0&&(t.bgalt=Ye)}(e("STICKY")??"").trim().toLowerCase()==="true"&&(t.stk=1);let f=e("GAP");f!==void 0&&(t.gap=Math.max(0,we(f,24)));let h=e("ALIGN");h!==void 0&&(t.al=as(h));let b=e("SIZE");b!==void 0&&(t.sz=V(b,0)||void 0);let m=cr(e("LETTERSPACING"));m.px!==0&&(t.ls=m.px),m.em!==0&&(t.lse=m.em);let y=ss(e("TRANSFORM"));y!==0&&(t.tr=y);let x=e("WIDTH");if(x!==void 0){let Ke=x.trim().toLowerCase();Ke==="fit"?t.wfit=1:/^[0-9.]+ch$/.test(Ke)?t.wch=parseFloat(Ke)||void 0:/px$/i.test(Ke)&&(t.wpx=V(Ke,0)||void 0)}let g=e("HEIGHT");g!==void 0&&/px$/i.test(g.trim())&&(t.hpx=V(g,0)||void 0);let T=e("LINEHEIGHT");T!==void 0&&(t.lh=kn(T,0)||void 0);let L=e("FONT");L&&(t.f=Jt(L));let C=e("WEIGHT");C!==void 0&&(t.wt=Rt(C,!1));let O=e("STROKE");O&&/^[0-9.]+px\s+(#[0-9a-fA-F]{3,8}|rgba?\([0-9.,%\s/]+\)|[a-zA-Z]+)$/.test(O.trim())&&(t.tstk=O.trim());let $=e("RATIOS");$&&/^[0-9a-zA-Z.,\s]+$/.test($.trim())&&(t.ratios=$.trim());let H=(e("VALIGN")??"").trim().toLowerCase();(H==="center"||H==="bottom")&&(t.va=H);let R=(e("JUSTIFY")??"").trim().toLowerCase();R==="space-between"&&(t.jus=R);let G=(e("ANCHOR")??"").trim().toLowerCase();(G==="bottom"||G==="top")&&(t.anch=G,t.anchOff=we(e("ANCHOROFFSET"),16),t.anchIn=we(e("INSET"),16));let ee=ue(e("GLOW"),"");ee&&(t.glow=ee);let F=Ke=>{let Ye=e(Ke);return Ye&&/^[0-9a-zA-Z#.,%\s()/-]+$/.test(Ye.trim())?Ye.trim():void 0},oe=F("BORDERLEFT");oe&&(t.bdl=oe);let X=F("BORDERRIGHT");X&&(t.bdr=X);let S=F("BORDERTOP");S&&(t.bdt=S);let D=F("BORDERBOTTOM");D&&(t.bdb=D);let U=e("BLUR");U!==void 0&&(t.blur=Math.max(0,we(U,0))||void 0),(e("WRAP")??"").trim().toLowerCase()==="true"&&(t.wrap=1);let j=(e("MARKER")??"").trim().toLowerCase();j==="check"&&(t.marker=j);let ce=e("SLIDEWIDTH");ce!==void 0&&(t.sw=V(ce,0)||void 0);let J=e("ASPECT");J&&/^[0-9.]+\s*\/\s*[0-9.]+$/.test(J.trim())&&(t.asp=J.trim());let le=e("ASPECTMID");le&&/^[0-9.]+\s*\/\s*[0-9.]+$/.test(le.trim())&&(t.aspM=le.trim());let Ne=e("ASPECTSMALL");Ne&&/^[0-9.]+\s*\/\s*[0-9.]+$/.test(Ne.trim())&&(t.aspS=Ne.trim());let Xe=(e("POSITION")??"").trim().toLowerCase(),nt=/^([0-9.]+)%\s+([0-9.]+)%$/.exec(Xe);nt&&(t.posx=parseFloat(nt[1])/100,t.posy=parseFloat(nt[2])/100),(e("WRAP")??"").trim().toLowerCase()==="false"&&(t.nowrap=1);let Pt=ue(e("DOTCOLOR"),"");Pt&&(t.dotC=Pt);let St=ue(e("DOTACTIVECOLOR"),"");St&&(t.dotA=St);let Et=ue(e("BTNBACKGROUND"),"");Et&&(t.btnBg=Et);let Dt=F("BTNBORDER");Dt&&(t.btnBd=Dt);let Oe=e("TRACKPAD");Oe!==void 0&&(t.padT=Math.max(0,we(Oe,0)));let Je=ue(e("RESULTCOLOR"),"");Je&&(t.resC=Je);let W=ue(e("METACOLOR"),"");W&&(t.metaC=W);let k=ue(e("TAGBACKGROUND"),"");k&&(t.tagBg=k);let N=F("TAGBORDER");N&&(t.tagBd=N);let B=ue(e("TAGCOLOR"),"");B&&(t.tagC=B);let M=e("LIFT");M!==void 0&&(t.lift=V(M,0)||void 0);let Y=e("MARGINLEFT")!==void 0?we(e("MARGINLEFT"),0):c?.[3],z=e("MARGINRIGHT")!==void 0?we(e("MARGINRIGHT"),0):c?.[1];Y!==void 0&&Y!==0&&(t.ml=Y),z!==void 0&&z!==0&&(t.mr=z),(e("FONTSTYLE")??"").trim().toLowerCase()==="italic"&&(t.it=1),(e("NOWRAP")??"").trim().toLowerCase()==="true"&&(t.nwr=1),(e("ELLIPSIS")??"").trim().toLowerCase()==="true"&&(t.ell=1),(e("OVERFLOW")??"").trim().toLowerCase()==="hidden"&&(t.ovf=1);let ie=e("MINHEIGHT");ie!==void 0&&(t.minh=V(ie,0)||void 0),(e("DISABLED")??"").trim().toLowerCase()==="true"&&(t.dis=1);let te=(e("HIDE")??"").trim().toLowerCase();(te==="small"||te==="mid")&&(t.hide=te);let pe=En(e("PADDINGSMALL"));pe&&(t.padS=pe);let de=e("SIZESMALL");de!==void 0&&(t.szS=V(de,0)||void 0);let he=e("WIDTHSMALL");he!==void 0&&(t.wS=V(he,0)||void 0);let ke=(e("BGSIZE")??"").trim().toLowerCase();(ke==="contain"||ke==="cover")&&(t.bgsz=ke);let ve=(e("BGPOSITION")??"").trim().toLowerCase(),Fe=/^([0-9.]+)%\s+([0-9.]+)%$/.exec(ve);Fe?(t.bgpx=parseFloat(Fe[1])/100,t.bgpy=parseFloat(Fe[2])/100):ve==="top"?t.bgpy=0:ve==="bottom"&&(t.bgpy=1);let $t=ue(e("FOCUSCOLOR"),"");$t&&(t.focC=$t)}function ud(t,e,n,r={rules:new Map,classes:new Map},i=Ua){let a=pr(t.props,r),s=a.size>0?[...t.props,...[...a.entries()].map(([c,d])=>({name:c,value:d,span:t.span}))]:t.props,o=c=>{(A(s,"DISABLED")??"").trim().toLowerCase()==="true"&&(c.dis=1);let d=ue(A(s,"FOCUSCOLOR"),"");d&&(c.focC=d),(A(s,"FOCUSRING")??"").trim().toLowerCase()==="always"&&(c.focA=1);let p=(A(s,"HIDE")??"").trim().toLowerCase();(p==="small"||p==="mid")&&(c.hide=p)},l=c=>{let d=or(Xt(t.props,r,"hover"));d&&(c.hov=d);let p=or(Xt(t.props,r,"active"));p&&(c.act2=p);let u=or(Xt(t.props,r,"focus"));u&&(c.foc=u);let f=or(Xt(t.props,r,"mobile"));f&&(c.mob=f);let h=or(Xt(t.props,r,"tablet"));h&&(c.tab=h)};switch(t.kind){case"Image":{let c=A(s,"HEIGHT"),d={t:"img",src:et(A(s,"SOURCE")??A(s,"SRC")??""),alt:A(s,"ALT")??"",w:V(A(s,"WIDTH"),0),h:V(c,0)},p=A(s,"RADIUS")??"",u=p.trim().split(/\s+/);if(u.length===4){let O=u.map($=>V($,0));d.r4=[O[0],O[1],O[2],O[3]],d.r=O[0]}else{let O=V(p,0);O>0&&(d.r=O)}if(c!==void 0&&c.trim().toLowerCase()!=="auto"&&d.h>0){d.fit=1;let O=(A(s,"POSITION")??"center").trim().toLowerCase();d.pos=O==="top"?0:O==="bottom"?2:1}let f=A(s,"ASPECT");f&&/^[0-9.]+\s*\/\s*[0-9.]+$/.test(f.trim())&&(d.asp=f.trim(),d.fit=1);let h=A(s,"ASPECTMID");h&&/^[0-9.]+\s*\/\s*[0-9.]+$/.test(h.trim())&&(d.aspM=h.trim());let b=A(s,"ASPECTSMALL");b&&/^[0-9.]+\s*\/\s*[0-9.]+$/.test(b.trim())&&(d.aspS=b.trim());let m=/^([0-9.]+)%\s+([0-9.]+)%$/.exec((A(s,"POSITION")??"").trim());m&&(d.posx=parseFloat(m[1])/100,d.posy=parseFloat(m[2])/100,d.fit=1);let y=/^([0-9.]+)%\s+([0-9.]+)%$/.exec((A(s,"POSITIONMID")??"").trim());y&&(d.posMx=parseFloat(y[1])/100,d.posMy=parseFloat(y[2])/100);let x=/^([0-9.]+)%\s+([0-9.]+)%$/.exec((A(s,"POSITIONSMALL")??"").trim());x&&(d.posSx=parseFloat(x[1])/100,d.posSy=parseFloat(x[2])/100);let g=A(s,"WIDTHSMALL");g&&(d.wS=V(g,0)||void 0);let T=A(s,"HEIGHTSMALL");T&&(d.hS=V(T,0)||void 0);let L=A(s,"BORDER");L&&/^[0-9a-zA-Z#.,%\s()/-]+$/.test(L.trim())&&(d.bd=L.trim());let C=dr(A(s,"SHADOW"));return C?d.shx=C:(A(s,"SHADOW")??"").trim().toLowerCase()==="card"?d.shx="0 12px 34px rgba(0,0,0,0.35)":(A(s,"SHADOW")??"").trim().toLowerCase()==="soft"&&(d.shx="0 6px 18px rgba(0,0,0,0.18)"),l(d),o(d),Ee(d,s,i),Sn(d,d.src,i),d}case"Slide":{let c={t:"img",src:et(A(s,"SOURCE")??""),alt:A(s,"ALT")??"",w:0,h:0};Sn(c,c.src,i);let d=A(s,"CAPTION")??"";if(!d)return Ee(c,s,i),c;let p=s.find(h=>h.name.toUpperCase()==="CAPTION"),u=p&&typeof p.value=="string"?Zt(n,"SLIDE",p.valueSpan,d):void 0,f={t:"box",k:"stack",c:[c,{t:"p",x:d,...u!==void 0?{e:u}:{}}]};return Ee(f,s,i),f}case"Link":{let c=s.find(X=>X.name.toUpperCase()==="TEXT"),d={t:"a",href:et(A(s,"URL")??"#"),x:A(s,"TEXT")??t.text??A(s,"URL")??"Link"};lr(s,"ACTIVE")&&(d.act=1);let p=kt(A(s,"BACKGROUND"),"");p&&(d.bg=p);let u=ue(A(s,"COLOR"),"");u&&(d.fg=u);let f=A(s,"RADIUS");f!==void 0&&(d.rad=V(f,999));let h=A(s,"BORDER");h&&/^[0-9a-zA-Z#.,%\s()/-]+$/.test(h.trim())&&(d.bd=h.trim()),lr(s,"INLINE")&&(d.inl=1);let b=(A(s,"WIDTH")??"").trim().toLowerCase();b==="full"?d.full=1:b&&(d.wpx=V(b,0)||void 0);let m=A(s,"SIZE");m!==void 0&&(d.sz=V(m,0)||void 0);let y=A(s,"FONT");y&&(d.f=Jt(y));let x=A(s,"SIZESMALL");x&&(d.szS=V(x,0)||void 0);let g=A(s,"ICONGAP");g&&(d.icg=V(g,0));let T=A(s,"WEIGHT");T!==void 0&&(d.wt=Rt(T,!1));let L=En(A(s,"PADDING"));L&&(d.pad=L);let C=A(s,"ICON");C&&(d.ic=et(C));let O=A(s,"ICONSIZE");O!==void 0&&(d.ics=V(O,0)||void 0);let $=A(s,"MINWIDTH");$!==void 0&&(d.minw=V($,0)||void 0);let H=dr(A(s,"SHADOW"));H&&(d.shx=H);let R=A(s,"LINEHEIGHT");R!==void 0&&(d.lh=kn(R,0)||void 0);let G=A(s,"MARGINBOTTOM");G!==void 0&&(d.mb=we(G,0));let ee=A(s,"MARGINTOP");ee!==void 0&&(d.mt=we(ee,0));let F=cr(A(s,"LETTERSPACING"));F.em?d.lse=F.em:F.px&&(d.ls=F.px);let oe=(A(s,"UNDERLINE")??"").trim().toLowerCase();if(oe==="false"?d.ul=0:oe==="true"&&(d.ul=1),c&&typeof c.value=="string"){let X=Zt(n,"LINK",c.valueSpan,d.x);X!==void 0&&(d.e=X)}return l(d),o(d),Ee(d,s,i),d}case"Button":{let c=(A(s,"ACTION")??"").trim().toUpperCase(),d={t:"btn",x:A(s,"TEXT")??t.text??"Button",act:c};e&&c==="SUBMIT_FORM"&&(d.sub=1);let p=(A(s,"VARIANT")??"").trim().toLowerCase();p==="dark"?d.dark=1:p==="outline"?d.out=1:p==="pill"&&(d.pill=1);let u=kt(A(s,"BACKGROUND"),"");u&&(d.bg=u);let f=ue(A(s,"COLOR"),"");f&&(d.fg=f),lr(s,"INLINE")&&(d.inl=1);let h=(A(s,"WIDTH")??"").trim().toLowerCase();h==="full"?d.full=1:h&&(d.wpx=V(h,0)||void 0);let b=A(s,"SIZE");b!==void 0&&(d.sz=V(b,0)||void 0);let m=A(s,"WEIGHT");m!==void 0&&(d.wt=Rt(m,!1));let y=A(s,"FONT");y&&(d.f=Jt(y));let x=A(s,"SIZESMALL");x&&(d.szS=V(x,0)||void 0);let g=A(s,"ICONGAP");g&&(d.icg=V(g,0));let T=A(s,"LINEHEIGHT");if(T){let U=parseFloat(T);Number.isFinite(U)&&U>0&&(d.lh=U)}let L=A(s,"MINHEIGHT");L&&(d.minh=Math.max(0,we(L,0))||void 0);let C=En(A(s,"PADDING"));C&&(d.pad=C);let O=A(s,"ICON");O&&(d.ic=et(O));let $=A(s,"ICONSIZE");$!==void 0&&(d.ics=V($,0)||void 0);let H=A(s,"MINWIDTH");H!==void 0&&(d.minw=V(H,0)||void 0);let R=dr(A(s,"SHADOW"));R&&(d.shx=R);let G=A(s,"RADIUS");G!==void 0&&(d.rad=V(G,0));let ee=A(s,"BORDER");ee&&/^[0-9a-zA-Z#.,%\s()/-]+$/.test(ee.trim())&&(d.bd=ee.trim());let F=A(s,"MARGINTOP");F!==void 0&&(d.mt=we(F,0));let oe=A(s,"MARGINBOTTOM");oe!==void 0&&(d.mb=we(oe,0));let X=s.find(U=>U.name.toUpperCase()==="TEXT"),S=X&&typeof X.value=="string"?Zt(n,"BUTTON",X.valueSpan,d.x):Zt(n,"BUTTON",t.textSpan,d.x);S!==void 0&&(d.e=S);let D=A(s,"ONCLICK");if(D){let U=Ht(D);U&&(d.ix=Ur(U))}return l(d),o(d),Ee(d,s,i),d}case"Input":{let c=(A(s,"TYPE")??"TEXT").trim().toUpperCase(),d={t:"in",name:A(s,"NAME")??"field",type:c,ph:A(s,"PLACEHOLDER")??"",req:lr(s,"REQUIRED")?1:0},p=A(s,"HEIGHT");p!==void 0&&(d.hgt=V(p,0)||void 0);let u=En(A(s,"PADDING"));u&&(d.pad=u);let f=A(s,"RADIUS");f!==void 0&&(d.rad=V(f,0));let h=ue(A(s,"BACKGROUND"),"");h&&(d.bg=h);let b=A(s,"BORDER");b&&/^[0-9a-zA-Z#.,%\s()/-]+$/.test(b.trim())&&(d.bd=b.trim());let m=A(s,"SIZE");m!==void 0&&(d.sz=V(m,0)||void 0);let y=A(s,"LABELSIZE");if(y!==void 0&&(d.ls=V(y,0)||void 0),(A(s,"FULL")??"").trim().toLowerCase()==="true"&&(d.full=1),c==="SELECT"){let x=(A(s,"OPTIONS")??"").split("|").map(g=>g.trim()).filter(Boolean);x.length>0&&(d.opts=x)}return l(d),o(d),Ee(d,s,i),d}case"Video":{let c={t:"vid",src:et(A(s,"SOURCE")??A(s,"SRC")??"")};return Ee(c,s,i),c}}}function fd(t){switch(t.op){case"heading":return{t:"h",l:t.level,x:t.text};case"text":return{t:"p",x:t.text};case"quote":return{t:"quote",x:t.text,attr:t.attribution??""};case"button":return{t:"btn",x:t.text,act:(t.action??"").trim().toUpperCase()};case"image":return{t:"img",src:et(t.src),alt:t.alt,w:0,h:0};case"spacer":return{t:"spacer",h:Math.max(0,t.height)};default:return{t:"spacer",h:0}}}function vt(t,e,n,r,i={rules:new Map,classes:new Map},a=new Map,s=[],o=Ua){switch(t.kind){case"Plugin":{let l=fi(n,t);return l?{t:"plugin",html:l.renderHtml(t,ar),ops:l.renderCanvas(t,ar).map(fd),c:t.children.map(c=>vt(c,e,n,r,i,a,s,o))}:{t:"spacer",h:0}}case"Leaf":{let l=Zt(r,t.tag,t.textSpan,t.text),c=t.accents&&t.accents.length>0?t.accents.map(d=>{let p={s:d.text,c:ue(d.color,"")};return d.weight!==void 0&&(p.w=Rt(d.weight,!1)),d.link!==void 0&&(p.href=et(d.link)),p}).filter(d=>d.c!==""||d.href):void 0;if(t.tag==="H1"||t.tag==="H2"||t.tag==="H3"){let d=t.tag==="H1"?1:t.tag==="H2"?2:3,p=t.props??[],u=pr(p,i);for(let L of p)typeof L.value=="string"&&L.name.toUpperCase()!=="CLASS"&&u.set(L.name.toUpperCase(),L.value);let f={},h=u.get("SIZE");if(h){let L=is(h);L?(f.sz=L[2],f.szS=L[0]):/^-?\d+(?:\.\d+)?px$/.test(h.trim())&&(f.sz=V(h,0))}let b=u.get("WEIGHT");b&&(f.wt=Rt(b,!0));let m=u.get("COLOR");if(m){let L=ue(m,"");L&&(f.fg=L)}let y=u.get("ALIGN");y&&(f.al=y.trim().toLowerCase());let x=u.get("MARGINTOP");x&&/^-?\d+(?:\.\d+)?px$/.test(x.trim())&&(f.mt=V(x,0));let g=u.get("MARGINBOTTOM");g&&/^-?\d+(?:\.\d+)?px$/.test(g.trim())&&(f.mb=V(g,0));let T=u.get("FONT");return T&&(f.fnt=T),{t:"h",l:d,x:t.text,...c?{ac:c}:{},...l!==void 0?{e:l}:{},...f}}if(t.tag==="ITEM")return{t:"li",x:t.text,...c?{ac:c}:{},...l!==void 0?{e:l}:{}};if(t.tag==="CODE"){let d=t.props??[],p=pr(d,i);for(let b of d)typeof b.value=="string"&&b.name.toUpperCase()!=="CLASS"&&p.set(b.name.toUpperCase(),b.value);let u={},f=p.get("SIZE");if(f){let b=is(f);b?(u.sz=b[2],u.szS=b[0]):/^-?\d+(?:\.\d+)?px$/.test(f.trim())&&(u.sz=V(f,0))}let h=Xt(d,i,"mobile").get("SIZE");return h&&/^-?\d+(?:\.\d+)?px$/.test(h.trim())&&(u.szS=V(h,0)),{t:"code",x:t.text,...t.codeTitle?{title:t.codeTitle}:{},...t.highlight?{hl:1}:{},...l!==void 0?{e:l}:{},...u}}return t.tag==="TEXT"?{t:"p",x:t.text,tx:1,...c?{ac:c}:{},...l!==void 0?{e:l}:{}}:{t:"p",x:t.text,...c?{ac:c}:{},...l!==void 0?{e:l}:{}}}case"Container":{if(t.tag==="CAROUSEL"){let p=es("CAROUSEL",t.props??[],i),u=t.children.filter(m=>m.kind==="Slide").map(m=>{let y=m,x=A(y.props,"CAPTION")??"",g={src:et(A(y.props,"SOURCE")??""),alt:A(y.props,"ALT")??"",cap:x},T=A(y.props,"NAME");T&&(g.nm=T);let L=A(y.props,"RESULT");L&&(g.rs=L);let C=A(y.props,"DATE");C&&(g.dt=C);let O=A(y.props,"TAG");O&&(g.tg=O);let $=y.props.find(H=>H.name.toUpperCase()==="CAPTION");if($&&typeof $.value=="string"){let H=Zt(r,"SLIDE",$.valueSpan,x);H!==void 0&&(g.e=H)}return Sn(g,g.src,o),g}),f=A(t.props??[],"VISIBLE")??A(i.rules.get("CAROUSEL")??[],"VISIBLE"),h=Math.min(4,Math.max(1,parseInt(f??"1",10)||1));p?.img&&Sn(p,p.img,o);let b={t:"car",slides:u,...(A(t.props??[],"FOCUSRING")??"").trim().toLowerCase()==="always"?{focA:1}:{},h:p?.hpx??0,pv:h,...p?{st:p}:{}};return Ee(b,t.props??[],o),b}if(t.tag==="COLUMNS"){let p=es("COLUMNS",t.props??[],i);p?.img&&Sn(p,p.img,o);let u={t:"box",k:"columns",c:t.children.map(f=>vt(f,e,n,r,i,a,s,o)),...p?{st:p}:{}};return Ee(u,t.props??[],o),u}if(t.tag==="TABLE"){let p=t.children.filter(f=>f.kind==="Container"&&f.tag==="ROW");if(p.length>0){let h={t:"table",rows:p.map(b=>b.kind==="Container"?b.children.filter(m=>m.kind==="Leaf").map(m=>m.kind==="Leaf"?m.text:""):[])};return r&&(h.er=p.map(b=>b.kind==="Container"?b.children.filter(m=>m.kind==="Leaf").map(m=>m.kind==="Leaf"?Zt(r,"CELL",m.textSpan,m.text)??-1:-1):[])),Ee(h,t.props??[],o),h}let u={t:"box",k:"stack",c:t.children.map(f=>vt(f,e,n,r,i,a,s,o))};return Ee(u,t.props??[],o),u}let l=t.tag==="NAV"?"nav":t.tag==="LIST"?"list":t.tag==="HEADER"?"header":t.tag==="SECTION"?"section":t.tag==="FOOTER"?"footer":t.tag==="MAIN"?"main":t.tag==="SIDEBAR"?"sidebar":t.tag==="CALLBAR"?"callbar":"stack",c=es(t.tag,t.props??[],i);c?.img&&Sn(c,c.img,o);let d={t:"box",k:l,c:t.children.map(p=>vt(p,e,n,r,i,a,s,o)),...c?{st:c}:{}};return Ee(d,t.props??[],o),d.t==="box"&&ld(d,t),d}case"Effect":return{t:"spacer",h:0};case"Form":{let l=pr(t.props??[],i),c=A(t.props??[],"COLUMNS")??l.get("COLUMNS"),d=A(t.props??[],"GAP")??l.get("GAP"),p=nr(t),u={t:"form",title:t.title??"",c:t.children.map(f=>vt(f,!0,n,r,i,a,s,o)),...c!==void 0?{cols:Math.min(2,Math.max(1,parseInt(c,10)||1))}:{},...d!==void 0?{gap:V(d,16)}:{},...p.endpoint??p.destinations[0]?.endpoint?{act:p.endpoint??p.destinations[0]?.endpoint,...p.key?{key:p.key}:{},...p.subject?{subj:p.subject}:{},ok:p.success,err:p.error,...p.configured?{cfg:1}:{},...p.taintMode&&p.destinations.length>0?{dst:p.destinations.map(f=>({n:f.name,u:f.endpoint,f:f.fields,...f.web3forms?{w:1}:{}}))}:{}}:{}};return Ee(u,t.props??[],o),u}case"DataTable":case"DataForm":case"DataStats":{let l=a.get(t.table),c=l?.fields??[],d=t.kind==="DataForm",p=d?_n(t,l):void 0,u=t.props.find(F=>F.name==="LIVE"),f=u!==void 0&&(u.value===!0||typeof u.value=="string"&&u.value.trim().toUpperCase()==="TRUE"),h=t.props.find(F=>F.name==="ROWCALL"),b=t.props.find(F=>F.name==="FILTER"),m=t.props.find(F=>F.name==="JOIN"),y=t.props.find(F=>F.name==="PAGE"),x=t.props.find(F=>F.name==="SEARCH"),g=t.props.find(F=>F.name==="SORT"),T=m&&typeof m.value=="string"?m.value.split(",").map(F=>F.trim()).filter(F=>F!==""):[],L=d?c.filter(F=>!F.owner):c,C=t.kind==="DataStats",O=F=>{let oe=t.props.find(X=>X.name===F);return oe!==void 0&&(oe.value===!0||typeof oe.value=="string"&&oe.value.trim().toUpperCase()==="TRUE")},$=t.props.find(F=>F.name==="SUM"),H=$&&typeof $.value=="string"?$.value.split(",").map(F=>F.trim()).filter(F=>F!==""):[],R=[...O("COUNT")?["count"]:[],...H.map(F=>`sum:${F}`),...O("RECENT")?["recent"]:[]],G=zn(t,l).slice(2,-1),ee=l?.backend==="supabase"?"supabase":l?.backend==="mysql"||l?.backend==="postgres"?"sql":void 0;return{t:"data",table:t.table,view:C?"stats":d?"form":"table",title:Yn(t),note:qi(t,l),labels:C?G:[...L.map(F=>ze(F.name)),...d?[]:T.map(F=>Wn(F))],fields:C?[]:L.map(F=>({n:F.name,ty:F.type,rq:F.required?1:0,...F.relation!==void 0?{rl:F.relation}:{}})),tail:C?Se.loadingStats:d?Vn(t):Se.loading,...ee?{be:ee}:{},...C&&H.length>0?{sm:H.join(",")}:{},...C?{sk:R}:{},...!d&&Qr(t)?{ed:1}:{},...p?{sub:p}:{},...f?{lv:1}:{},...h&&typeof h.value=="string"?{rc:h.value,rcl:ei(t)}:{},...b&&typeof b.value=="string"?{fl:b.value}:{},...T.length>0?{jn:T.join(",")}:{},...y&&typeof y.value=="string"&&y.value.trim()!==""?{pg:y.value.trim()}:{},...x&&typeof x.value=="string"&&x.value.trim()!==""?{sr:x.value}:{},...g&&typeof g.value=="string"&&g.value.trim()!==""?{so:g.value}:{},h:C?300:d?210+L.length*88:560}}case"Call":{let l={};for(let c of t.props)l[c.name.toLowerCase()]=String(c.value);return{t:"data",table:"",view:"call",title:"",note:"",labels:[],fields:[],tail:Xn(t),act:t.action,...Object.keys(l).length>0?{prm:l}:{},h:64}}case"PayButton":{let l=t.props.find(f=>f.name==="LINK"),c=t.props.find(f=>f.name==="AMOUNT"),d=t.props.find(f=>f.name==="ORDER"),p=s,u=typeof l?.value=="string"&&l.value!==""?l.value:p[0]?.links.find(f=>f.amount==="")?.url??p[0]?.links[0]?.url??"#";return{t:"data",table:"",view:"pay",title:"",note:"",labels:[],fields:[],tail:Jn(t),href:u,...typeof l?.value=="string"&&l.value!==""?{pl:l.value}:{},...typeof c?.value=="string"?{pa:c.value}:{},...typeof d?.value=="string"?{po:d.value}:{},h:64}}case"Tabs":{o.tabs+=1;let l=A(t.props,"ID")??jt("tabs",o.tabs),c=parseInt(A(t.props,"ACTIVE")??"1",10),d=Number.isInteger(c)?Math.min(t.tabs.length,Math.max(1,c))-1:0,p={t:"tabs",id:l,tabs:t.tabs.map(u=>({label:u.label,c:u.children.map(f=>vt(f,e,n,r,i,a,s,o))})),act:Math.max(0,d)};return Ee(p,t.props.filter(u=>u.name.toUpperCase()!=="ID"),o),o.ix.initiallyHidden.has(l)&&(p.hid=1),p}case"Playground":{let c={t:"box",k:"stack",c:[{t:"p",x:"Live playground: edit the Kelik source and the compiled page updates as you type. The interactive editor runs on the HTML target; the presets are below."},...t.presets.map(d=>({t:"code",x:d.code,title:d.label,hl:1}))]};return Ee(c,t.props.filter(d=>d.name.toUpperCase()!=="ID"),o),c}case"Accordion":{o.acc+=1;let l=A(t.props,"ID")??jt("accordion",o.acc),c=parseInt(A(t.props,"OPEN")??"0",10),d=Number.isInteger(c)&&c>=1?Math.min(t.items.length,c)-1:-1,p={t:"acc",id:l,items:t.items.map(u=>({title:u.title,c:u.children.map(f=>vt(f,e,n,r,i,a,s,o))})),...lr(t.props,"MULTI")?{multi:1}:{},open:d};return Ee(p,t.props.filter(u=>u.name.toUpperCase()!=="ID"),o),o.ix.initiallyHidden.has(l)&&(p.hid=1),p}case"Modal":{let l={t:"modal",id:t.id,title:A(t.props,"TITLE")??t.id,close:A(t.props,"CLOSE")??"Close",c:t.children.map(c=>vt(c,e,n,r,i,a,s,o))};return Ee(l,t.props,o),l}case"Countdown":{let l=A(t.props,"LABEL")??"",c=qt(t.target),d=c===null?t.target:Hn(c),p={t:"dyn",k:"count",target:t.target,label:l,done:A(t.props,"DONE")??"Countdown finished",fb:l?`${l} ${d}`:d};return Ee(p,t.props,o),p}case"OpenHours":{let l=A(t.props,"HOURS")??"",c={t:"dyn",k:"hours",hours:l,open:A(t.props,"OPEN")??"Open now",closed:A(t.props,"CLOSED")??"Closed",fb:`Opening hours: ${l}`};return Ee(c,t.props,o),c}case"Include":case"Slot":case"Pages":return{t:"spacer",h:0};default:return t.kind==="Image"||t.kind==="Link"||t.kind==="Button"||t.kind==="Input"||t.kind==="Video"||t.kind==="Slide"?ud(t,e,r,i,o):{t:"spacer",h:0}}}function hd(t){let e=t.page?.style,n=e?.props??[],r=new Map;for(let h of e?.rules??[])r.set(h.selector.toUpperCase(),h.props);let i=(h,b)=>{let m=r.get(h);return m?A(m,b):void 0},a=ue(A(n,"COLOR"),"#111111"),s=V(A(n,"SIZE"),16),o=as(A(n,"ALIGN")),l=kn(A(n,"LINEHEIGHT"),1.5),c=ss(A(n,"TRANSFORM")),d=(h,b,m,y,x)=>{let g=i(h,"LETTERSPACING")!==void 0?cr(i(h,"LETTERSPACING")):cr(A(n,"LETTERSPACING")),T=is(i(h,"SIZE")),L=i(h,"FONT"),C=i(h,"STROKE");return{s:T?T[2]:V(i(h,"SIZE"),b),c:ue(i(h,"COLOR"),a),a:as(i(h,"ALIGN")??o),lh:kn(i(h,"LINEHEIGHT"),l),ls:g.px,...g.em!==0?{lse:g.em}:{},tr:i(h,"TRANSFORM")!==void 0?ss(i(h,"TRANSFORM")):c,w:Rt(i(h,"WEIGHT"),m),mt:i(h,"MARGINTOP")!==void 0?we(i(h,"MARGINTOP"),y):y,mb:i(h,"MARGINBOTTOM")!==void 0?we(i(h,"MARGINBOTTOM"),x):x,...L?{f:Jt(L)}:{},...T?{cl:T}:{},...C&&/^[0-9.]+px\s+(#[0-9a-fA-F]{3,8}|rgba?\([0-9.,%\s/]+\)|[a-zA-Z]+)$/.test(C.trim())?{stk:C.trim()}:{},...(i(h,"FONTSTYLE")??"").trim().toLowerCase()==="italic"?{it:1}:{},...i(h,"SIZESMALL")!==void 0?{szS:V(i(h,"SIZESMALL"),0)||void 0}:{},...(i(h,"NOWRAP")??"").trim().toLowerCase()==="true"?{nwr:1}:{},...(i(h,"ELLIPSIS")??"").trim().toLowerCase()==="true"?{ell:1}:{},...["small","mid"].includes((i(h,"HIDE")??"").trim().toLowerCase())?{hide:(i(h,"HIDE")??"").trim().toLowerCase()}:{}}},p=d("P",s,!1,0,14),u=A(n,"WIDTH"),f=u!==void 0?parseFloat(u):NaN;return{bg:kt(A(n,"BACKGROUND"),"#ffffff"),fg:a,font:Jt(A(n,"FONT")),base:s,align:o,cw:Number.isFinite(f)&&f>=480&&f<=1600?Math.round(f):860,btnBg:kt(i("BUTTON","BACKGROUND"),"#0b57d0"),btnFg:ue(i("BUTTON","COLOR"),"#ffffff"),btnR:V(i("BUTTON","RADIUS"),8),btnDark:"#282A35",link:ue(i("LINK","COLOR"),"#0b57d0"),h1:d("H1",Math.round(s*2.35),!0,16,12),h2:d("H2",Math.round(s*1.75),!0,30,12),h3:d("H3",Math.round(s*1.3),!0,20,10),p,tx:r.has("TEXT")?d("TEXT",p.s,!1,0,14):p,mono:Jt(i("CODE","FONT")??"Consolas,'Courier New',monospace"),codeS:V(i("CODE","SIZE"),Math.max(13,s-1)),codeBg:ue(i("CODE","BACKGROUND"),"#ffffff"),codeFg:ue(i("CODE","COLOR"),"#1d2a32"),secBg:i("SECTION","BACKGROUND")?kt(i("SECTION","BACKGROUND"),""):"",secFg:i("SECTION","COLOR")?ue(i("SECTION","COLOR"),""):"",secR:V(i("SECTION","RADIUS"),6),hdrBg:i("HEADER","BACKGROUND")?kt(i("HEADER","BACKGROUND"),""):"",hdrFg:ue(i("HEADER","COLOR"),"#ffffff"),...i("FOOTER","BACKGROUND")?{ftrBg:kt(i("FOOTER","BACKGROUND"),""),ftrFg:ue(i("FOOTER","COLOR"),a)}:{},sbBg:ue(i("SIDEBAR","BACKGROUND"),"#E7E9EB"),sbFg:ue(i("SIDEBAR","COLOR"),a),sbW:Math.min(420,Math.max(160,V(i("SIDEBAR","WIDTH"),250))),gut:A(n,"GUTTER")!==void 0?Math.min(80,Math.max(0,we(A(n,"GUTTER"),24))):24,spc:A(n,"SPACING")!==void 0?Math.max(0,V(A(n,"SPACING"),0)):-1,linkS:V(i("LINK","SIZE"),s),linkW:Rt(i("LINK","WEIGHT"),!1),linkLh:kn(i("LINK","LINEHEIGHT"),l),linkMb:i("LINK","MARGINBOTTOM")!==void 0?we(i("LINK","MARGINBOTTOM"),0):-1,linkU:(i("LINK","UNDERLINE")??"").trim().toLowerCase()==="false"?0:1,navAct:ue(i("LINK","ACTIVEBACKGROUND"),""),hdrH:V(i("HEADER","HEIGHT"),0),hdrBd:(()=>{let h=i("HEADER","BORDERBOTTOM")??i("HEADER","BORDER");return h&&/^[0-9a-zA-Z#.,%\s()/-]+$/.test(h.trim())?h.trim():""})(),hdrBlur:V(i("HEADER","BLUR"),0),brand:(()=>{let h=cr(i("HEADER","LETTERSPACING"));return{s:V(i("HEADER","SIZE"),Math.round(s*1.3)),lh:kn(i("HEADER","LINEHEIGHT"),1.15),ls:h.px,lse:h.em,w:Rt(i("HEADER","WEIGHT"),!0),f:i("HEADER","FONT")?Jt(i("HEADER","FONT")):""}})(),cbR:V(i("CALLBAR","RADIUS"),14),cbS:V(i("CALLBAR","SIZE"),s)}}function Pe(t,e=!0){let n="";if(e&&t.id&&(n+=` id="${E(t.id)}"`),t.rev&&(n+=` data-reveal="${E(t.rev)}"`),t.sif){let r=JSON.stringify({field:t.sif[0],op:t.sif[1],value:t.sif[2]});n+=` data-showif="${E(r)}"`}return t.aria&&(n+=` aria-label="${E(t.aria)}"`),n}function ts(t){if(!t||t.length===0)return"";let e=t.map(([n,r])=>`${n} ${r}w`).join(", ");return` srcset="${E(e)}" sizes="(max-width: 760px) 100vw, (max-width: 1200px) 80vw, 1140px"`}function ns(t,e){if(!e||e.length===0)return P(t).replace(/\n/g,"<br>");let n="",r=0;for(let i of e){let a=t.indexOf(i.s,r);if(a<0)continue;n+=P(t.slice(r,a));let s=P(i.s);i.w!==void 0&&i.w!==0&&(s=`<strong>${s}</strong>`),i.href&&(s=`<a href="${E(i.href)}">${s}</a>`),n+=s,r=a+i.s.length}return n+=P(t.slice(r)),n.replace(/\n/g,"<br>")}function xt(t,e){switch(t.t){case"h":return`<h${t.l}>${ns(t.x,t.ac)}</h${t.l}>`;case"p":return`<p>${ns(t.x,t.ac)}</p>`;case"li":return`<li>${ns(t.x,t.ac)}</li>`;case"a":return t.act?`<a href="${E(t.href)}" aria-current="page"${Pe(t)}>${P(t.x)}</a>`:`<a href="${E(t.href)}"${Pe(t)}>${P(t.x)}</a>`;case"code":return`${t.title?`<p>${P(t.title)}</p>`:""}<pre>${P(t.x)}</pre>`;case"table":{let n=t.rows.map((r,i)=>{let a=i===0?"th":"td";return`<tr>${r.map(s=>`<${a}>${P(s)}</${a}>`).join("")}</tr>`}).join("");return`<table${Pe(t)}>${n}</table>`}case"btn":{let n=Pe(t);if(t.ix){n+=` data-kelik-onclick="${E(t.ix)}"`;let r=t.ix.indexOf(":"),i=r<0?t.ix:t.ix.slice(0,r),a=r<0?"":t.ix.slice(r+1);a&&(i==="TOGGLE"||i==="SHOW"||i==="HIDE"||i==="CLOSE")&&(n+=` aria-controls="${E(a)}"`),(i==="TOGGLE"||i==="SHOW")&&(n+=` aria-expanded="${e.hidden.has(a)?"false":"true"}"`),i==="HIDE"&&(n+=' aria-expanded="true"'),i==="OPEN"&&a&&(n+=` aria-haspopup="dialog" aria-controls="${E(a)}"`)}return`<button type="${t.sub?"submit":"button"}"${n}>${P(t.x)}</button>`}case"img":{e.img+=1;let n=`<img src="${E(t.src)}" alt="${E(t.alt)}"${Pe(t)}${ts(t.vars)}`,r=t.w||t.nw,i=t.h||t.nh;return r&&(n+=` width="${r}"`),i&&(n+=` height="${i}"`),n+=e.img===1?' loading="eager"':' loading="lazy"',n+">"}case"in":{e.field+=1;let n=t.id??`kelik-f-${e.field}`,r=`<label for="${E(n)}">${P(t.name)}</label>`,i=` data-kelik-field="${E(Ge(t.name))}"`,a=o=>t.sif?`<div${Pe(t,!1)}>${o}</div>`:o;if(t.type==="SELECT"){let o=(t.opts??[]).map(c=>`<option>${P(c)}</option>`).join(""),l=t.ph?`<option value="">${P(t.ph)}</option>`:"";return a(`${r}<select id="${E(n)}"${i}${t.req?" required":""}>${l}${o}</select>`)}if(t.type==="TEXTAREA")return a(`${r}<textarea id="${E(n)}"${i}${t.ph?` placeholder="${E(t.ph)}"`:""}${t.req?" required":""}></textarea>`);let s=`${r}<input id="${E(n)}" type="${E(t.type.toLowerCase())}"${i}`;return t.ph&&(s+=` placeholder="${E(t.ph)}"`),t.req&&(s+=" required"),a(s+">")}case"vid":return`<p${Pe(t)}><a href="${E(t.src)}">Video</a></p>`;case"quote":{let n=t.attr?`<p>${P(t.attr)}</p>`:"";return`<blockquote><p>${P(t.x)}</p>${n}</blockquote>`}case"spacer":return"";case"plugin":return t.html+t.c.map(n=>xt(n,e)).join("");case"form":{let n=t.title?`<h2>${P(t.title)}</h2>`:"",r=t.dst?` data-destinations="${E(JSON.stringify(t.dst))}"`:"",i=t.act?` method="post" action="${E(t.act)}" data-kelik-form data-kelik-form-id="${t.fid??0}" data-endpoint="${E(t.act)}" data-configured="${t.cfg?"1":"0"}"${t.key?` data-key="${E(t.key)}"`:""}${t.subj?` data-subject="${E(t.subj)}"`:""} data-success="${E(t.ok??"")}" data-error="${E(t.err??"")}"${r}`:` data-kelik-form data-kelik-form-id="${t.fid??0}" data-configured="0" data-success="${E(t.ok??"")}" data-error="${E(t.err??"")}"`,a=`<input type="checkbox" name="${tr}" tabindex="-1" autocomplete="off" aria-hidden="true" style="display:none">`,s=`<p class="kelik-form-status" role="status" aria-live="polite" data-kelik-form-status="${t.fid??0}"></p>`;return`<form${i}${Pe(t)}>${n}${t.c.map(o=>xt(o,e)).join("")}${a}${s}</form>`}case"data":{if(t.view==="call")return`<section><p><button type="button">${P(t.tail)}</button></p></section>`;if(t.view==="pay")return`<section><p><a href="${E(t.href??"#")}">${P(t.tail)}</a></p></section>`;let n=`<h2>${P(t.title)}</h2><p>${P(t.note)}</p>`;if(t.view==="table"){let i=t.labels.map(a=>`<th>${P(a)}</th>`).join("");return`<section>${n}<table><tr>${i}</tr></table><p>${P(t.tail)}</p></section>`}let r=t.fields.map((i,a)=>{e.field+=1;let s=`kelik-f-${e.field}`,o=i.ty==="EMAIL"?"email":i.ty==="TEL"?"tel":i.ty==="NUMBER"?"number":i.ty==="DATE"?"date":i.ty==="PASSWORD"?"password":i.ty==="URL"||i.ty==="IMAGE"?"url":"text";return`<label for="${s}">${P(t.labels[a])}</label><input id="${s}" type="${o}"${i.rq?" required":""}>`}).join("");return`<section>${n}<form>${r}<button type="submit">${P(t.tail)}</button></form></section>`}case"car":{let n=t.slides.map(r=>{e.img+=1;let i=[r.nm,r.rs,r.dt,r.tg].filter(Boolean),a=i.length>0?`<figcaption>${i.map(o=>`<p>${P(o)}</p>`).join("")}</figcaption>`:r.cap?`<figcaption>${P(r.cap)}</figcaption>`:"",s=`${r.nw?` width="${r.nw}"`:""}${r.nh?` height="${r.nh}"`:""}`;return`<figure><img src="${E(r.src)}" alt="${E(r.alt)}"${ts(r.vars)}${s} loading="${e.img===1?"eager":"lazy"}">${a}</figure>`}).join("");return`<ul${Pe(t)}>${n}</ul>`}case"tabs":{let n=t.tabs.map((i,a)=>{let s=a===t.act;return`<button type="button" role="tab" id="${E(t.id)}-tab-${a}" aria-selected="${s?"true":"false"}" aria-controls="${E(t.id)}-panel-${a}" tabindex="${s?"0":"-1"}">${P(i.label)}</button>`}).join(""),r=t.tabs.map((i,a)=>{let s=i.c.map(o=>xt(o,e)).join("");return`<section role="tabpanel" id="${E(t.id)}-panel-${a}" aria-labelledby="${E(t.id)}-tab-${a}" tabindex="0">${s}</section>`}).join("");return`<div data-kelik-tabs id="${E(t.id)}"${Pe(t,!1)}><div role="tablist">${n}</div>${r}</div>`}case"acc":{let n=t.items.map((r,i)=>{let a=i===t.open,s=r.c.map(o=>xt(o,e)).join("");return`<details${a?" open":""}><summary>${P(r.title)}</summary><div>${s}</div></details>`}).join("");return`<div data-kelik-acc data-multi="${t.multi?"1":"0"}" id="${E(t.id)}"${Pe(t,!1)}>${n}</div>`}case"modal":{let n=t.c.map(r=>xt(r,e)).join("");return`<section role="dialog" aria-label="${E(t.title)}" id="${E(t.id)}"${Pe(t,!1)}><h2>${P(t.title)}</h2>${n}<p><button type="button" data-kelik-onclick="CLOSE:${E(t.id)}">${P(t.close)}</button></p></section>`}case"dyn":return t.k==="count"?`<p data-countdown="${E(t.target)}" data-label="${E(t.label)}" data-done="${E(t.done)}" role="timer"${Pe(t)}>${P(t.fb)}</p>`:`<p><span data-hours="${E(t.hours)}" data-open="${E(t.open)}" data-closed="${E(t.closed)}"${Pe(t)}>${P(t.fb)}</span></p>`;case"box":{let n="";if(t.st?.img){e.img+=1;let a=`${t.st.nw?` width="${t.st.nw}"`:""}${t.st.nh?` height="${t.st.nh}"`:""}`;n=`<img src="${E(t.st.img)}" alt="${E(t.st.bgalt??"")}"${ts(t.st.vars)}${a} loading="${e.img===1?"eager":"lazy"}">`}let r=Pe(t);if(t.k==="list"){let a=t.c.map(s=>s.t==="li"?xt(s,e):`<li>${xt(s,e)}</li>`).join("");return`<ul${r}>${a}</ul>`}let i=n+t.c.map(a=>xt(a,e)).join("");return t.k==="nav"?`<nav${r}>${i}</nav>`:t.k==="header"?`<header${r}>${i}</header>`:t.k==="section"?`<section${r}>${i}</section>`:t.k==="footer"?`<footer${r}>${i}</footer>`:t.k==="main"?`<main${r}>${i}</main>`:t.k==="sidebar"?`<aside aria-label="Sidebar"${r}>${i}</aside>`:t.k==="callbar"?`<nav aria-label="Quick contact"${r}>${i}</nav>`:r?`<div${r}>${i}</div>`:i}default:return""}}function md(t){let e=new Set,n=c=>{if(!c||typeof c!="object")return;if(Array.isArray(c)){for(let p of c)n(p);return}let d=c;d.hid===1&&typeof d.id=="string"&&e.add(d.id);for(let p of Object.values(d))n(p)};n(t);let r={field:0,img:0,hidden:e},i=t.map(c=>({node:c,html:xt(c,r)})),a='<a href="#kelik-text">Skip to content</a>';if(t.some(c=>c.t==="box"&&c.k==="main"))return a+i.map(c=>c.html).join("");let o=a,l=!1;for(let c of i)c.node.t==="box"&&(c.node.k==="header"||c.node.k==="footer"||c.node.k==="callbar")?(l&&(o+="</main>",l=!1),o+=c.html):(l||(o+="<main>",l=!0),o+=c.html);return l&&(o+="</main>"),o}function hi(t){for(let e of t){if(e.t==="h")return e.x;if(e.t==="box"||e.t==="form"){let n=hi(e.c);if(n)return n}if(e.t==="plugin"){let n=hi(e.ops)??hi(e.c);if(n)return n}}}function Na(t,e,n=!1){let r=0,i={sidebar:!1,table:!1,code:!1,headerBand:e.hdrBg!=="",hdrExact:e.hdrH>0,sectionBand:e.secBg!=="",columns:!1,carousel:!1,sticky:!1,bgimg:!1,pill:!1,boxst:!1,grad:e.bg.includes("gradient(")||e.btnBg.includes("gradient("),bd:!1,band:!1,imgx:!1,menu:!1,callbar:!1,accent:!1,chips:!1,boxes:!1,nav:!1,vid:!1,quote:!1,img:!1,data:!1,form:!1,routed:!1,ix:!1,tabs:!1,acc:!1,modal:!1,dyn:!1,countdown:!1,reveal:!1,showif:!1,toggle:!1,copy:!1,share:!1,fonts:n,assets:!1,fx:!1,fxP:!1,fxG:!1,fxPx:!1},a=s=>{for(let o of s){o.t==="code"&&(i.code=!0),o.t==="data"&&(i.data=!0),(o.t==="h"||o.t==="p"||o.t==="li")&&o.ac&&(i.accent=!0,o.ac.some(c=>c.c?.includes("gradient("))&&(i.grad=!0)),o.t==="a"&&(o.ic||o.pad||o.shx)&&(i.pill=!0),o.t==="btn"&&(o.ic||o.pad||o.shx||o.bd)&&(i.pill=!0),o.t==="img"&&(o.asp||o.bd||o.shx||o.posx!==void 0||o.r4)&&(i.imgx=!0),o.t==="vid"&&(i.vid=!0),o.t==="quote"&&(i.quote=!0),o.t==="a"&&o.inl&&(i.chips=!0),o.t==="btn"&&o.inl&&(i.chips=!0),o.t==="a"&&o.bg&&r++,o.t==="box"&&(i.boxes=!0,o.k==="nav"&&(i.nav=!0)),o.t==="table"&&(i.table=!0),o.t==="car"&&(i.carousel=!0,i.imgx=!0,i.band=!0,o.st?.bd&&(i.bd=!0),o.st?.bg?.includes("gradient(")&&(i.grad=!0)),o.t==="img"&&(i.img=!0),o.t==="img"&&(o.r||o.fit)&&(i.imgx=!0),o.t==="a"&&o.bg&&(i.pill=!0,o.bd&&(i.bd=!0),o.bg.includes("gradient(")&&(i.grad=!0)),o.t==="btn"&&(o.bg||o.out||o.pill||o.full)&&(i.pill=!0,o.bg?.includes("gradient(")&&(i.grad=!0)),o.t==="box"&&o.fx&&(i.fx=!0,i.boxst=!0,i.band=!0,o.fx.p&&(i.fxP=!0),o.fx.g&&(i.fxG=!0),o.fx.px!==void 0&&(i.fxPx=!0),o.fx.rv!==void 0&&(i.ix=!0,i.reveal=!0)),o.t==="box"&&(o.k==="sidebar"&&(i.sidebar=!0),o.k==="callbar"&&(i.callbar=!0),o.k==="header"&&o.c.some(c=>c.t==="box"&&c.k==="nav")&&(i.menu=!0),o.k==="columns"&&(i.columns=!0),o.st&&(i.boxst=!0),o.k==="header"&&(o.st?.bg||o.st?.img)&&(i.headerBand=!0),(o.st?.bg||o.st?.img||o.st?.bd||o.st?.sh||o.st?.shx||o.st?.glow||o.st?.bdl||o.st?.bdr||o.st?.bdt||o.st?.bdb)&&(i.sectionBand=!0,i.band=!0),(o.st?.bd||o.st?.bdl||o.st?.bdr||o.st?.bdt||o.st?.bdb||o.st?.btnBd)&&(i.bd=!0),o.st?.bg?.includes("gradient(")&&(i.grad=!0),o.st?.wrap&&(i.chips=!0),o.st?.marker&&(i.band=!0),o.st?.stk&&(i.sticky=!0),o.st?.img&&(i.bgimg=!0),a(o.c)),o.t==="form"&&(i.form=!0,o.dst&&o.dst.length>0&&(i.routed=!0),a(o.c)),o.t==="plugin"&&(a(o.ops),a(o.c));let l=o;if((l.id||l.hid||l.rev||l.sif)&&(i.ix=!0),l.rev&&(i.reveal=!0),l.sif&&(i.showif=!0),o.t==="btn"&&o.ix){i.ix=!0;let c=o.ix.split(":")[0];(c==="TOGGLE"||c==="SHOW"||c==="HIDE")&&(i.toggle=!0),c==="COPY"&&(i.copy=!0),c==="SHARE"&&(i.share=!0),(c==="OPEN"||c==="CLOSE")&&(i.modal=!0)}if(o.t==="tabs"){i.ix=!0,i.tabs=!0;for(let c of o.tabs)a(c.c)}if(o.t==="acc"){i.ix=!0,i.acc=!0;for(let c of o.items)a(c.c)}o.t==="modal"&&(i.ix=!0,i.modal=!0,a(o.c)),o.t==="dyn"&&(i.ix=!0,i.dyn=!0,o.k==="count"&&(i.countdown=!0)),o.t==="img"&&o.vars&&(i.assets=!0),o.t==="car"&&o.slides.some(c=>c.vars)&&(i.assets=!0),o.t==="box"&&o.st?.vars&&(i.assets=!0)}};return a(t),r>=2&&(i.chips=!0),i}var gd="var y=S.length&&S[0].t==='box'&&S[0].st&&S[0].st.stk?0:(T.spc>=0?0:24);BL=1;var x=colX(),w=colW();for(var c=0;c<S.length;c++){y=lay(S[c],x,w,y)}contentH=T.spc>=0?y:y+24;",bd=`var sb=-1;for(var i=0;i<S.length;i++){if(S[i].t==='box'&&S[i].k==='sidebar'){sb=i;break}}
 var y=S.length&&S[0].t==='box'&&S[0].k==='header'&&(T.hdrBg||(S[0].st&&(S[0].st.bg||S[0].st.img)))?(S[0].st&&S[0].st.stk?0:4):24;
 if(sb>=0&&W>=760){
  BL=1;for(var a=0;a<sb;a++){y=lay(S[a],24,W-48,y)}
  var top=y,sbw=T.sbW;
  BL=0;var sy=laySidebar(S[sb],0,sbw,top);
  var mx=sbw+28,mw=Math.min(W-mx-24,T.cw),my=top;
  for(var b=sb+1;b<S.length;b++){my=lay(S[b],mx,mw,my)}
  var bot=Math.max(sy,my);
  items.unshift({k:'sbbg',x:0,y:top,w:sbw,h:bot-top+24});
  contentH=bot+24;
 }else{
  BL=1;var x=colX(),w=colW();
  for(var c=0;c<S.length;c++){y=lay(S[c],x,w,y)}
  contentH=y+24;
 }`;function Oa(t,e=!1){let n=e?",e":"",r=e?",e:(e===undefined?-1:e)":"",i=e?",e:(n.e===undefined?-1:n.e)":"",a=e?",e:(c.e===undefined?-1:c.e)":"";return`
var cv=document.getElementById('z'),cx=cv.getContext('2d');
${t.sticky||t.callbar||t.modal?"var zo=document.getElementById('zo'),zoc=zo&&zo.getContext?zo.getContext('2d'):null;":"var zo=null,zoc=null;"}
var performance=window.performance||{now:Date.now};
var W=0,H=0,DPR=1,items=[],hits=[],contentH=0,SY=0,focusIdx=-1,FVMOD=0,hoverIdx=-1,caretOn=true,formY=-1,firstInput=-1,FG=null,HDR=0,AL=null,SZ=0,LS=0,LSE=0,TR=0,BL=1,cars=[],CBAR=0,INCOL=0,HDRH=0,rafP=0,OVT=0,PD=null,CDRAG=null,LHOV=0,FNT=null,WTOV=-1,STK=null,SELN=null,MARK=null,HOVSET={},ACTSET={},PX=-1,PY=-1,ITG=0,NWRG=0,ELLG=0;
var STATS={draws:0,scrollDraws:0,mainItems:0,overlayItems:0};
var imgs={},vids={};
${t.ix?"var IX={open:{},pos:{},f:{}};var MODAL=null,MODALRETN=null;var IXRM=!!(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches);":""}
function font(s,b,f,it){return (it?'italic ':'')+(b===1?'bold ':b>1?b+' ':'')+s+'px '+(f||T.font)}
function hideMatch(h){return h==='small'?W<=760:h==='mid'?W<=1024:false}
function rr4(x,y,w,h,r4){var tl=Math.min(r4[0],w/2,h/2),tr=Math.min(r4[1],w/2,h/2),br=Math.min(r4[2],w/2,h/2),bl=Math.min(r4[3],w/2,h/2);cx.beginPath();cx.moveTo(x+tl,y);cx.lineTo(x+w-tr,y);cx.arcTo(x+w,y,x+w,y+tr,tr);cx.lineTo(x+w,y+h-br);cx.arcTo(x+w,y+h,x+w-br,y+h,br);cx.lineTo(x+bl,y+h);cx.arcTo(x,y+h,x,y+h-bl,bl);cx.lineTo(x,y+tl);cx.arcTo(x,y,x+tl,y,tl);cx.closePath()}
function dprCap(d){return Math.min(3,Math.max(1,d||1))}
function setup(){DPR=dprCap(window.devicePixelRatio);W=document.documentElement.clientWidth;H=window.innerHeight||document.documentElement.clientHeight;cv.width=Math.round(W*DPR);cv.height=Math.round(H*DPR);cv.style.width=W+'px';cv.style.height=H+'px';${t.sticky||t.callbar||t.modal?"if(zo&&zo.style){zo.width=cv.width;zo.height=cv.height;zo.style.width=W+'px';zo.style.height=H+'px'}":""}if(document.body.style&&T.bg&&T.bg.indexOf('gradient')<0)document.body.style.background=T.bg}
function colW(){return Math.min(W-2*(T.gut||24),T.cw)}
function colX(){return (W-colW())/2}
function xf(txt,tr){txt=String(txt);if(tr===1)return txt.toUpperCase();if(tr===2)return txt.toLowerCase();if(tr===3)return txt.replace(/\\b\\w/g,function(m){return m.toUpperCase()});return txt}
function wrap(txt,f,mw,ls){cx.font=f;cx.letterSpacing=(ls||0)+'px';var segs=String(txt).split('\\n');if(segs.length>1){var out=[];for(var si=0;si<segs.length;si++){var part=wrap(segs[si],f,mw,ls);for(var sj=0;sj<part.length;sj++)out.push(part[sj])}return out}var words=String(txt).split(/\\s+/).filter(Boolean);if(!words.length)return[''];var toks=[];for(var wi=0;wi<words.length;wi++){var parts=words[wi].split(/(?<=-)/);for(var pi=0;pi<parts.length;pi++)toks.push({s:parts[pi],sp:pi===0&&toks.length>0})}var lines=[],cur='';function pushTok(tk){if(cx.measureText(tk.s).width<=mw){cur=tk.s;return}var chunk='';for(var ci=0;ci<tk.s.length;ci++){var t2=chunk+tk.s[ci];if(chunk&&cx.measureText(t2).width>mw){lines.push(chunk);chunk=tk.s[ci]}else chunk=t2}cur=chunk}for(var i=0;i<toks.length;i++){if(!cur){pushTok(toks[i]);continue}var t=cur+(toks[i].sp?' ':'')+toks[i].s;if(cx.measureText(t).width<=mw){cur=t}else{lines.push(cur);pushTok(toks[i])}}if(cur)lines.push(cur);return lines.length?lines:['']}
function alignX(a,x,w,lw){return a==='center'?x+(w-lw)/2:a==='right'?x+w-lw:x}
function sizeOf(style){var s2=style.s;if(W<=760&&style.szS){s2=style.szS}else if(style.cl){s2=Math.max(style.cl[0],Math.min(style.cl[2],W*style.cl[1]/100))}else if(style.hd&&W<760){s2=Math.max(20,Math.round(s2*0.55))}if(SZ)s2=SZ;return s2}
function lsOf(style,s2){if(LSE)return s2*LSE;if(LS)return LS;if(style.lse)return s2*style.lse;return style.ls||0}
function addText(txt,style,x,w,y,mb${n}){var s2=sizeOf(style);var f=font(s2,WTOV>=0?WTOV:style.b,FNT||style.f,style.it||ITG),lh=s2*(LHOV||style.lh||1.5),ls=lsOf(style,s2),tr=TR||style.tr||0;var nwr=style.nwr||NWRG,ell=style.ell||ELLG;var lines;if(nwr){var t1=xf(txt,tr);cx.font=f;cx.letterSpacing=ls+'px';if(ell&&cx.measureText(t1).width>w){while(t1.length>1&&cx.measureText(t1+'\u2026').width>w)t1=t1.slice(0,-1);t1+='\u2026'}lines=[t1]}else lines=wrap(xf(txt,tr),f,w,ls);var out=[],dy=(lh-s2*1.117)/2;cx.font=f;cx.letterSpacing=ls+'px';for(var i=0;i<lines.length;i++){var lw=cx.measureText(lines[i]).width;out.push({s:lines[i],x:alignX(style.a,x,w,lw),y:y+i*lh+dy})}var it={k:'tx',lines:out,font:f,color:style.c,ls:ls${r}};var stk=STK||style.stk;if(typeof stk==='string'&&stk)it.stk=stk;items.push(it);return y+lines.length*lh+mb}
${t.accent?`function addRichText(txt,ac,style,x,w,y,mb${n}){var s2=sizeOf(style);var lh=s2*(LHOV||style.lh||1.5),ls=lsOf(style,s2),tr=TR||style.tr||0,dy=(lh-s2*1.117)/2;var full=xf(txt,tr);var cols=[],wgts=[],hrefs=[];for(var ci=0;ci<full.length;ci++){cols.push(style.c);wgts.push(WTOV>=0?WTOV:style.b);hrefs.push(null)}var cur=0;for(var ai=0;ai<ac.length;ai++){var seg=xf(ac[ai].s,tr);var at=full.indexOf(seg,cur);if(at<0)continue;for(var cj=at;cj<at+seg.length;cj++){if(ac[ai].c)cols[cj]=ac[ai].c;if(ac[ai].w!==undefined)wgts[cj]=ac[ai].w;if(ac[ai].href)hrefs[cj]=ac[ai].href}cur=at+seg.length}var words=[];var re=/\\S+/g,m,prevEnd=0;while((m=re.exec(full))!==null){words.push({s:m[0],c:cols[m.index],b:wgts[m.index],href:hrefs[m.index],br:full.slice(prevEnd,m.index).indexOf('\\n')>=0?1:0});prevEnd=m.index+m[0].length}if(!words.length)words.push({s:'',c:style.c,b:style.b,href:null});var fam=FNT||style.f;var rit=style.it||ITG;function wf(b){return font(s2,b,fam,rit)}cx.font=wf(style.b);cx.letterSpacing=ls+'px';var spw=cx.measureText(' ').width;var lines=[],line=[],lw=0;var nwr=style.nwr||NWRG,ell=style.ell||ELLG;for(var wi=0;wi<words.length;wi++){if(words[wi].br&&line.length){lines.push(line);line=[];lw=0}cx.font=wf(words[wi].b);var ww=cx.measureText(words[wi].s).width;var add=(line.length?spw:0)+ww;if(!nwr&&line.length&&lw+add>w){lines.push(line);line=[];lw=0;add=ww}line.push({s:words[wi].s,c:words[wi].c,b:words[wi].b,href:words[wi].href,w:ww});lw+=add}if(line.length)lines.push(line);if(nwr&&ell&&lines.length===1){var tot0=0;for(var ei=0;ei<lines[0].length;ei++)tot0+=lines[0][ei].w+(ei?spw:0);if(tot0>w){cx.font=wf(style.b);var ew=cx.measureText('\u2026').width;while(lines[0].length&&tot0+ew>w){var last=lines[0][lines[0].length-1];if(last.s.length>1){cx.font=wf(last.b);var ow=last.w;last.s=last.s.slice(0,-1);last.w=cx.measureText(last.s).width;tot0-=ow-last.w}else{tot0-=last.w+spw;lines[0].pop()}}if(lines[0].length){lines[0][lines[0].length-1].s+='\u2026';cx.font=wf(lines[0][lines[0].length-1].b);lines[0][lines[0].length-1].w=cx.measureText(lines[0][lines[0].length-1].s).width}}}var out=[];for(var li=0;li<lines.length;li++){var L=lines[li],tot=0;for(var lj=0;lj<L.length;lj++)tot+=L[lj].w+(lj?spw:0);var rx=alignX(style.a,x,w,tot),runs=[];for(var lk=0;lk<L.length;lk++){if(lk)rx+=spw;runs.push({s:L[lk].s,x:rx,c:L[lk].c,b:L[lk].b,href:L[lk].href,w:L[lk].w});if(L[lk].href)hits.push({x:rx,y:y+li*lh,w:L[lk].w,h:lh,kind:'a',n:{t:'a',href:L[lk].href,x:L[lk].s}});rx+=L[lk].w}out.push({runs:runs,y:y+li*lh+dy})}var it={k:'txr',lines:out,font:wf(style.b),fs:s2,fam:fam||'',it:rit,ls:ls${r}};var stk=STK||style.stk;if(typeof stk==='string'&&stk)it.stk=stk;items.push(it);return y+lines.length*lh+mb}`:""}
function rr(x,y,w,h,r){r=Math.min(r,w/2,h/2);cx.beginPath();cx.moveTo(x+r,y);cx.arcTo(x+w,y,x+w,y+h,r);cx.arcTo(x+w,y+h,x,y+h,r);cx.arcTo(x,y+h,x,y,r);cx.arcTo(x,y,x+w,y,r);cx.closePath()}
${t.grad?`function splitTop(str){var parts=[],depth=0,cur='';for(var i=0;i<str.length;i++){var ch=str[i];if(ch==='(')depth++;if(ch===')')depth--;if(ch===','&&depth===0){parts.push(cur);cur=''}else cur+=ch}parts.push(cur);return parts}
function stopParse(parts,si){var stops=[];for(var j=si;j<parts.length;j++){var p=parts[j].trim(),pm=/^(rgba?\\([^)]+\\)|hsla?\\([^)]+\\)|#[0-9a-fA-F]+|[a-zA-Z]+)(\\s+(-?[0-9.]+)%)?$/.exec(p);if(pm)stops.push([pm[1]==='transparent'?'rgba(0,0,0,0)':pm[1],pm[3]!==undefined?parseFloat(pm[3])/100:null])}for(var k=0;k<stops.length;k++){if(stops[k][1]===null)stops[k][1]=stops.length===1?0:k/(stops.length-1)}return stops}
function bgLayer(layer,x,y,w,h){layer=layer.trim();var li=layer.indexOf('linear-gradient('),ri=layer.indexOf('radial-gradient(');if(li===0){var inner=layer.slice(16,-1),parts=splitTop(inner);var ang=180,si=0;var m0=/(-?[0-9.]+)deg/.exec(parts[0]);if(m0){ang=parseFloat(m0[1]);si=1}else if(/to /.test(parts[0])){ang=parts[0].indexOf('right')>=0?90:parts[0].indexOf('left')>=0?270:parts[0].indexOf('top')>=0?0:180;si=1}var rad=(ang-90)*Math.PI/180,dx=Math.cos(rad),dy=Math.sin(rad),cxm=x+w/2,cym=y+h/2,L=Math.abs(w*dx)+Math.abs(h*dy);var g=cx.createLinearGradient(cxm-dx*L/2,cym-dy*L/2,cxm+dx*L/2,cym+dy*L/2);var stops=stopParse(parts,si);for(var k=0;k<stops.length;k++)g.addColorStop(Math.max(0,Math.min(1,stops[k][1])),stops[k][0]);cx.fillStyle=g;cx.fillRect(x,y,w,h);return}if(ri===0){var inner2=layer.slice(16,-1),parts2=splitTop(inner2);var head=parts2[0].trim(),si2=0,rx=w/2,ry=h/2,px=x+w/2,py=y+h/2;var sm=/([0-9.]+)px\\s+([0-9.]+)px/.exec(head);if(sm){rx=parseFloat(sm[1])/2;ry=parseFloat(sm[2])/2;si2=1}else if(/^circle/.test(head)){var cm=/([0-9.]+)px/.exec(head);rx=ry=cm?parseFloat(cm[1]):Math.max(w,h)/2;si2=1}var am=/at\\s+(-?[0-9.]+)%\\s+(-?[0-9.]+)%/.exec(head);if(am){px=x+w*parseFloat(am[1])/100;py=y+h*parseFloat(am[2])/100;si2=1}var stops2=stopParse(parts2,si2);cx.save();cx.translate(px,py);cx.scale(rx,ry);var g2=cx.createRadialGradient(0,0,0,0,0,1);for(var k2=0;k2<stops2.length;k2++)g2.addColorStop(Math.max(0,Math.min(1,stops2[k2][1])),stops2[k2][0]);cx.fillStyle=g2;cx.beginPath();cx.arc(0,0,1,0,6.3);cx.fill();cx.restore();return}cx.fillStyle=layer;cx.fillRect(x,y,w,h)}
function bgFill(bg,x,y,w,h){if(bg&&bg.indexOf('gradient(')>=0){var layers=splitTop(bg);for(var li2=layers.length-1;li2>=0;li2--)bgLayer(layers[li2],x,y,w,h)}else{cx.fillStyle=bg||T.bg;cx.fillRect(x,y,w,h)}}
function gradText(c,x,w){if(c&&c.indexOf('linear-gradient(')===0){var parts=splitTop(c.slice(16,-1));var si=/deg|to /.test(parts[0])?1:0;var st=stopParse(parts,si);if(st.length){var g=cx.createLinearGradient(x,0,x+Math.max(w,1),0);for(var k=0;k<st.length;k++)g.addColorStop(Math.max(0,Math.min(1,st[k][1])),st[k][0]);return g}}return c}`:`function bgFill(bg,x,y,w,h){cx.fillStyle=bg||T.bg;cx.fillRect(x,y,w,h)}
function gradText(c){return c}`}
${t.bd||t.pill||t.band?"function bdParse(bd){var w=/([0-9.]+)px/.exec(bd||'');var c=/(rgba?\\([^)]+\\)|#[0-9a-fA-F]+|[a-zA-Z]+)\\s*$/.exec((bd||'').trim());var bs=(bd||'').toLowerCase();return{w:w?parseFloat(w[1]):1,c:c?c[1]:'#999999',dash:bs.indexOf('dashed')>=0?[6,4]:bs.indexOf('dotted')>=0?[2,3]:null}}":""}
${t.band?`function shParse(sh){var m=/^(-?[0-9.]+)(?:px)?\\s+(-?[0-9.]+)(?:px)?\\s+([0-9.]+)(?:px)?(?:\\s+(-?[0-9.]+)(?:px)?)?\\s+(.+)$/.exec(sh||'');if(!m)return null;return{x:parseFloat(m[1]),y:parseFloat(m[2]),b:parseFloat(m[3]),sp:m[4]?parseFloat(m[4]):0,c:m[5]}}
function applyShadow(it){var sh=it.shx?shParse(it.shx):null;if(sh){cx.shadowColor=sh.c;cx.shadowBlur=sh.b;cx.shadowOffsetX=sh.x;cx.shadowOffsetY=sh.y;return sh}if(it.sh){cx.shadowColor='rgba(0,0,0,'+(it.sh===1?'0.35':'0.18')+')';cx.shadowBlur=it.sh===1?34:18;cx.shadowOffsetY=it.sh===1?12:6;return{sp:0}}return 0}
function clearShadow(){cx.shadowColor='transparent';cx.shadowBlur=0;cx.shadowOffsetX=0;cx.shadowOffsetY=0}
function sideLine(bd,x1,y1,x2,y2){if(!bd)return;var b=bdParse(bd);cx.lineWidth=b.w;cx.strokeStyle=b.c;cx.beginPath();cx.moveTo(x1,y1);cx.lineTo(x2,y2);cx.stroke()}
// Backdrop blur via a quarter-resolution offscreen: downscaling
// does most of the blur work, so scroll frames stay cheap even
// with software rasterisation (full-res filter blur per frame
// was the dominant scroll cost on glass headers/cards).
var BLOC=null;
function blurDraw(sx,sy,sw,sh,dx,dy,dw,dh,r){var q=0.25;if(!BLOC)BLOC=document.createElement('canvas');var bw=Math.max(1,Math.round(sw*q)),bh=Math.max(1,Math.round(sh*q));if(BLOC.width<bw)BLOC.width=bw;if(BLOC.height<bh)BLOC.height=bh;var bx=BLOC.getContext('2d');bx.setTransform(1,0,0,1,0,0);bx.clearRect(0,0,bw,bh);bx.drawImage(cv,sx,sy,sw,sh,0,0,bw,bh);try{cx.filter='blur('+Math.max(1,Math.round(r*q))+'px)';cx.drawImage(BLOC,0,0,bw,bh,dx,dy,dw,dh);cx.filter='none'}catch(_){cx.drawImage(BLOC,0,0,bw,bh,dx,dy,dw,dh)}}
function fillBandRaw(it,stp){if(stp){it=Object.assign({},it);if(stp.bg)it.bg=stp.bg;if(stp.bd)it.bd=stp.bd;if(stp.shx)it.shx=stp.shx;if(stp.sh)it.sh=stp.sh}var hasSh=applyShadow(it);var sp3=hasSh?hasSh.sp||0:0;if(it.r4)rr4(it.x-sp3,it.y-sp3,it.w+2*sp3,it.h+2*sp3,it.r4.map(function(v){return v+sp3}));else rr(it.x-sp3,it.y-sp3,it.w+2*sp3,it.h+2*sp3,(it.r||0)+sp3);if(hasSh&&it.bg){cx.fillStyle=it.bg.indexOf('gradient(')<0?it.bg:'rgba(0,0,0,1)';cx.fill();clearShadow()}cx.save();if(it.r4)rr4(it.x,it.y,it.w,it.h,it.r4);else rr(it.x,it.y,it.w,it.h,it.r||0);cx.clip();if(it.blur){try{blurDraw(it.x*DPR,(it.y-SY)*DPR,it.w*DPR,it.h*DPR,it.x,it.y,it.w,it.h,it.blur*DPR)}catch(_){}}if(it.bg)bgFill(it.bg,it.x,it.y,it.w,it.h);if(it.glow){var gx=it.x+it.w-30,gy=it.y+30;var gg=cx.createRadialGradient(gx,gy,0,gx,gy,60);gg.addColorStop(0,it.glow);gg.addColorStop(0.7,'rgba(0,0,0,0)');gg.addColorStop(1,'rgba(0,0,0,0)');cx.fillStyle=gg;cx.beginPath();cx.arc(gx,gy,60,0,6.3);cx.fill()}cx.restore();if(it.bd){var b=bdParse(it.bd);if(it.r4)rr4(it.x,it.y,it.w,it.h,it.r4);else rr(it.x,it.y,it.w,it.h,it.r||0);cx.lineWidth=b.w;cx.strokeStyle=b.c;(cx.setLineDash&&cx.setLineDash(b.dash||[]));cx.stroke();(cx.setLineDash&&cx.setLineDash([]))}sideLine(it.bdl,it.x,it.y,it.x,it.y+it.h);sideLine(it.bdr,it.x+it.w,it.y,it.x+it.w,it.y+it.h);sideLine(it.bdt,it.x,it.y,it.x+it.w,it.y);sideLine(it.bdb,it.x,it.y+it.h,it.x+it.w,it.y+it.h)}
function fillBand(it,stp){if(it.blur||it._i===undefined||!document.createElement){fillBandRaw(it,stp);return}var key=it._i+'|'+(stp?(stp.bg||'')+(stp.bd||'')+(stp.shx||'')+(stp.sh||''):'')+'|'+Math.round(it.w)+'x'+Math.round(it.h)+'|'+DPR;var sp=SPRITES[key];if(!sp){var shx2=stp&&stp.shx?stp.shx:it.shx,pad=2;if(shx2){var sh2=shParse(shx2);if(sh2)pad=Math.ceil(sh2.b+Math.max(Math.abs(sh2.x),Math.abs(sh2.y))+(sh2.sp||0))+2}var oc=document.createElement('canvas');oc.width=Math.max(1,Math.round((it.w+2*pad)*DPR));oc.height=Math.max(1,Math.round((it.h+2*pad)*DPR));var ocx=oc.getContext('2d');var sv2=cx;cx=ocx;cx.setTransform(DPR,0,0,DPR,(pad-it.x)*DPR,(pad-it.y)*DPR);fillBandRaw(it,stp);cx=sv2;sp={c:oc,pad:pad};SPRITES[key]=sp}cx.drawImage(sp.c,it.x-sp.pad,it.y-sp.pad,it.w+2*sp.pad,it.h+2*sp.pad)}`:""}
${t.img||t.bgimg?`function imgFor(src){if(!imgs[src]){var im=new Image();im.onload=function(){if(im.decode)im.decode().catch(function(){});if(!im._kw&&im.naturalWidth){im._kw=im.naturalWidth;im._kh=im.naturalHeight;if(/\\.svg(\\?|#|$)/i.test(src)&&window.fetch&&URL.createObjectURL){fetch(src).then(function(r){return r.text()}).then(function(t){if(t.indexOf('<svg')<0)return;var t2=t.replace(/\\swidth=(["'])[^"']*\\1/,' width="512"');if(/viewBox\\s*=/.test(t)){t2=t2.replace(/\\sheight=(["'])[^"']*\\1/,'')}else{t2=t2.replace(/\\sheight=(["'])[^"']*\\1/,' height="'+Math.max(1,Math.round(512*(im._kh||im._kw)/im._kw))+'"')}if(!/\\swidth=/.test(t2))t2=t2.replace('<svg','<svg width="512"');var u=URL.createObjectURL(new Blob([t2],{type:'image/svg+xml'}));var im2=new Image();im2.onload=function(){im2._kw=im._kw;im2._kh=im._kh;imgs[src]=im2;layout();draw()};im2.src=u}).catch(function(){})}}layout();draw()};im.src=src;imgs[src]=im}return imgs[src]}`:"function imgFor(src){if(!imgs[src]){var im=new Image();im.onload=function(){if(im.decode)im.decode().catch(function(){});layout();draw()};im.src=src;imgs[src]=im}return imgs[src]}"}
${t.assets?"function pickSrc(vars,src,need){if(!vars||!vars.length)return src;for(var i=0;i<vars.length;i++){if(vars[i][1]>=need)return vars[i][0]}return vars[vars.length-1][0]}":"function pickSrc(vars,src,need){return src}"}
${t.ix?`function ixSlug(s){return String(s).trim().toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'')}
function ixWalk(nodes,fn){for(var i=0;i<nodes.length;i++){var n=nodes[i];fn(n);if(n.c)ixWalk(n.c,fn);if(n.ops)ixWalk(n.ops,fn);if(n.t==='tabs'){for(var ti=0;ti<n.tabs.length;ti++)ixWalk(n.tabs[ti].c,fn)}if(n.t==='acc'){for(var ai=0;ai<n.items.length;ai++)ixWalk(n.items[ai].c,fn)}}}
function ixInit(){ixWalk(S,function(n){if(n.id&&n.t!=='modal')IX.open[n.id]=n.hid?0:1})}
function ixFields(){IX.f={};ixWalk(S,function(n){if(n.t==='in')IX.f[ixSlug(n.name)]=String(n.v||'')})}
function sifMatch(sif){var v=String(IX.f[sif[0]]||'').trim(),op=sif[1],val=String(sif[2]||'');if(op==='EQUALS')return v.toLowerCase()===val.trim().toLowerCase();if(op==='NOTEQUALS')return v.toLowerCase()!==val.trim().toLowerCase();if(op==='EMPTY')return v==='';return v!==''}
function ixHidden(n){return !!(n.id&&IX.open[n.id]===0)}
function ixFindModal(id){var found=null;ixWalk(S,function(n){if(!found&&n.t==='modal'&&n.id===id)found=n});return found}
function ixFocusNode(node,kind,act){for(var i=0;i<hits.length;i++){var h=hits[i];if(h.n===node&&(!kind||h.kind===kind)&&(act===undefined||h.act===act)){focusIdx=i;return}}if(focusIdx>=hits.length)focusIdx=hits.length-1}
function ixShift(mark,hmark,dx,dy){for(var i=mark;i<items.length;i++){var it=items[i];if(it.x!==undefined)it.x+=dx;if(it.y!==undefined)it.y+=dy;if(it.lines){for(var j=0;j<it.lines.length;j++){var L=it.lines[j];if(L.x!==undefined)L.x+=dx;if(L.y!==undefined)L.y+=dy;if(L.runs){for(var r=0;r<L.runs.length;r++)L.runs[r].x+=dx}}}if(it.cells){for(var c=0;c<it.cells.length;c++)it.cells[c].x+=dx}}for(var h=hmark;h<hits.length;h++){hits[h].x+=dx;hits[h].y+=dy}}
function ixAnnounce(msg){var el=document.getElementById('kelik-live');if(el){el.textContent='';setTimeout(function(){el.textContent=msg},30)}}
function ixCopyText(txt,msg){function done(){ixAnnounce(msg||'Copied')}if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(txt).then(done,function(){ixCopyFallback(txt,done)})}else ixCopyFallback(txt,done)}
function ixCopyFallback(txt,done){var t=document.createElement('textarea');t.value=txt;t.style.position='fixed';t.style.opacity='0';document.body.appendChild(t);t.select();try{document.execCommand('copy');done()}catch(e){}t.remove()}
function ixOpenModal(id,opener){var m=ixFindModal(id);if(!m)return;MODAL=m;MODALRETN=opener||null;layout();focusIdx=hits.length?0:-1;draw()}
function ixCloseModal(){if(!MODAL)return;var ret=MODALRETN;MODAL=null;MODALRETN=null;layout();if(ret)ixFocusNode(ret,'btn');draw()}
function ixAnchor(id){if(IX.open[id]===0){IX.open[id]=1;layout()}if(IX.pos[id]!==undefined){scrollToY(IX.pos[id]-(HDRH||0)-8)}else{var el=document.getElementById(id);if(el&&el.scrollIntoView)el.scrollIntoView()}}
function ixActivate(n){var raw=n.ix||'';var ci=raw.indexOf(':');var verb=ci<0?raw:raw.slice(0,ci),arg=ci<0?'':raw.slice(ci+1);if(verb==='TOGGLE'){IX.open[arg]=IX.open[arg]===0?1:0;layout();ixFocusNode(n,'btn');draw();return}if(verb==='SHOW'){IX.open[arg]=1;layout();ixFocusNode(n,'btn');draw();return}if(verb==='HIDE'){IX.open[arg]=0;layout();ixFocusNode(n,'btn');draw();return}if(verb==='OPEN'){ixOpenModal(arg,n);return}if(verb==='CLOSE'){ixCloseModal();return}if(verb==='COPY'){ixCopyText(arg,'Copied');return}if(verb==='SHARE'){var data={title:arg||document.title,url:location.href};if(navigator.share){navigator.share(data).catch(function(){})}else ixCopyText(location.href,'Link copied');return}}
`:""}
${t.tabs?`function layTabs(n,x,w,y){var act=n._act===undefined?n.act:n._act;if(act<0||act>=n.tabs.length)act=0;n._act=act;cx.font=font(T.base,1);cx.letterSpacing='0px';var tx=x,ty=y,rowH=48;for(var i=0;i<n.tabs.length;i++){var tw=Math.min(w,cx.measureText(n.tabs[i].label).width+36);if(tx+tw>x+w&&tx>x){tx=x;ty+=rowH+6}items.push({k:'tab',x:tx,y:ty,w:tw,h:rowH,txt:n.tabs[i].label,font:font(T.base,1),on:i===act?1:0});hits.push({x:tx,y:ty,w:tw,h:rowH,kind:'tab',n:n,act:i,fo:(n.fo||0)+i});tx+=tw+6}var py=ty+rowH+14;var tab=n.tabs[act];var by=py;if(tab){for(var j=0;j<tab.c.length;j++)by=lay(tab.c[j],x,w,by)}return by+8}
`:""}
${t.acc?`function layAcc(n,x,w,y){if(!n._open){n._open={};if(n.open>=0)n._open[n.open]=1}var cy=y;for(var i=0;i<n.items.length;i++){var open=n._open[i]?1:0;items.push({k:'acch',x:x,y:cy,w:w,h:52,txt:n.items[i].title,font:font(T.base,1),open:open});hits.push({x:x,y:cy,w:w,h:52,kind:'acc',n:n,act:i,fo:(n.fo||0)+i});cy+=52;if(open){var by=cy+8;for(var j=0;j<n.items[i].c.length;j++)by=lay(n.items[i].c[j],x+16,w-32,by);cy=by+4}cy+=8}return cy+4}
`:""}
${t.dyn?`function ixPad(v){return (v<10?'0':'')+v}
function dynCountText(n){var t=Date.parse(String(n.target).replace(' ','T'));if(isNaN(t))return n.fb;var diff=t-Date.now();if(diff<=0)return n.done;var ts=Math.floor(diff/1000),d=Math.floor(ts/86400),h=Math.floor((ts%86400)/3600),m=Math.floor((ts%3600)/60),s=ts%60;var core=ixPad(h)+'h '+ixPad(m)+'m '+ixPad(s)+'s';if(d>0)core=d+'d '+core;return n.label?n.label+' '+core:core}
function ixParseHours(raw){var DI={su:0,mo:1,tu:2,we:3,th:4,fr:5,sa:6};function pt(s){var m=/^(\\d{1,2}):(\\d{2})$/.exec(s.trim());if(!m)return null;var h=+m[1],mi=+m[2];if(h>24||mi>59||(h===24&&mi!==0))return null;return h*60+mi}function pd(s){var out=[];var parts=s.split(',');for(var i=0;i<parts.length;i++){var p=parts[i].trim().toLowerCase();var r=/^([a-z]{2})-([a-z]{2})$/.exec(p);if(r){var a=DI[r[1]],b=DI[r[2]];if(a===undefined||b===undefined)return null;var d=a;for(var k=0;k<7;k++){out.push(d);if(d===b)break;d=(d+1)%7}}else{if(DI[p]===undefined)return null;out.push(DI[p])}}return out}var week=[[],[],[],[],[],[],[]];var segs=String(raw).split(';');for(var si=0;si<segs.length;si++){var seg=segs[si].trim();if(!seg)continue;var m=/^([A-Za-z,-]+)\\s+(.+)$/.exec(seg);if(!m)return null;var days=pd(m[1]);if(!days)return null;var rest=m[2].trim();if(/^closed$/i.test(rest))continue;var ranges=rest.split(',');for(var ri=0;ri<ranges.length;ri++){var rm=/^(\\d{1,2}:\\d{2})-(\\d{1,2}:\\d{2})$/.exec(ranges[ri].trim());if(!rm)return null;var o=pt(rm[1]),c=pt(rm[2]);if(o===null||c===null)return null;if(c<=o)c+=1440;for(var di=0;di<days.length;di++)week[days[di]].push({o:o,c:c})}}for(var wi=0;wi<7;wi++)week[wi].sort(function(a,b){return a.o-b.o});return week}
function ixMinutesLabel(mins){var m=((mins%1440)+1440)%1440;return ixPad(Math.floor(m/60))+':'+ixPad(m%60)}
function dynHoursText(n){var week=ixParseHours(n.hours);if(!week)return n.fb;var now=new Date(),day=now.getDay(),mins=now.getHours()*60+now.getMinutes();var DN=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];var status=null;var yest=week[(day+6)%7];for(var i=0;i<yest.length;i++){if(yest[i].c>1440&&mins<yest[i].c-1440){status={open:true,closes:ixMinutesLabel(yest[i].c)};break}}if(!status){var today=week[day];for(var j=0;j<today.length;j++){if(mins>=today[j].o&&mins<today[j].c){status={open:true,closes:ixMinutesLabel(today[j].c)};break}}}if(!status){status={open:false,next:''};for(var ahead=0;ahead<8&&!status.next;ahead++){var d=(day+ahead)%7;for(var k=0;k<week[d].length;k++){var until=ahead*1440+week[d][k].o-mins;if(until>0){status.next=(ahead===0?'today':ahead===1?'tomorrow':DN[d])+' '+ixMinutesLabel(week[d][k].o);break}}}}var tpl=status.open?n.open:n.closed;return tpl.split('{next}').join(status.next||'').split('{closes}').join(status.closes||'').split('{hours}').join(n.hours).replace(/\\s+/g,' ').trim()}
function dynHoursOpen(n){var week=ixParseHours(n.hours);if(!week)return 0;var now=new Date(),day=now.getDay(),mins=now.getHours()*60+now.getMinutes();var yest=week[(day+6)%7];for(var i=0;i<yest.length;i++){if(yest[i].c>1440&&mins<yest[i].c-1440)return 1}var today=week[day];for(var j=0;j<today.length;j++){if(mins>=today[j].o&&mins<today[j].c)return 1}return 0}
function layDyn(n,x,w,y){var txt=n.k==='count'?dynCountText(n):dynHoursText(n);if(n.k==='count'){return addText(txt,{s:Math.round(T.base*1.7),b:1,c:FG||T.fg,a:AL||T.align,lh:1.3,ls:0,tr:0},x,w,y,12)}cx.font=font(T.base,1);cx.letterSpacing='0px';var tw=Math.min(w,cx.measureText(txt).width+36);var bx=alignX(AL||T.align,x,w,tw);items.push({k:'hours',x:bx,y:y,w:tw,h:44,txt:txt,font:font(T.base,1),open:dynHoursOpen(n)});return y+56}
`:""}
${t.modal?`function layModalOverlay(){var n=MODAL;if(!n)return;var mark=items.length,hmark=hits.length;items.push({k:'mdim',x:0,y:0,w:W,h:H,st:3});hits.push({x:0,y:0,w:W,h:H,kind:'mback',n:n,st:1,modal:1,fo:n.fo||0});var cardW=Math.min(560,W-32),mx=(W-cardW)/2;var innerW=cardW-48;var titleY=24;var cy=titleY+44;var titleMark=items.length;addText(n.title,{s:T.h2.s,b:T.h2.w,c:T.h2.c,a:'left',lh:T.h2.lh,ls:T.h2.ls,tr:T.h2.tr,hd:1},mx+24,innerW,cy-44,0);for(var ti=titleMark;ti<items.length;ti++)items[ti].st=3;for(var i=0;i<n.c.length;i++)cy=lay(n.c[i],mx+24,innerW,cy);var closeY=cy+10;var bm=btnMetrics({x:n.close});var bw=Math.min(innerW,Math.max(140,bm.w));var bx=mx+cardW-24-bw;var bit=btnItem({t:'btn',x:n.close,act:'',fo:n.cfo||0},bx,closeY,bw,48,bm,3);items.push(bit);hits.push({x:bx,y:closeY,w:bw,h:48,kind:'mclose',n:n,st:1,modal:1,fo:n.cfo||0});var cardH=closeY+48+24;var my=Math.max(16,(H-cardH)/2);items.splice(mark+1,0,{k:'mcard',x:mx,y:my,w:cardW,h:cardH,st:3});hits.splice(hmark+1,0,{x:mx,y:my,w:cardW,h:cardH,kind:'mcard',n:n,st:1,modal:1,fo:(n.fo||0)+0.5});ixShift(mark+2,hmark+2,0,my);for(var ii=mark;ii<items.length;ii++){if(items[ii].k!=='mdim'&&items[ii].k!=='mcard')items[ii].st=3}for(var hh=hmark;hh<hits.length;hh++){hits[hh].st=1;hits[hh].modal=1}}
`:""}
function layout(){if(W!==LW){SPRITES={};IMGS3={};LW=W}items=[];hits=[];cars=[];formY=-1;firstInput=-1;FG=null;HDR=0;AL=null;SZ=0;LS=0;LSE=0;TR=0;BL=1;CBAR=0;INCOL=0;LHOV=0;FNT=null;WTOV=-1;STK=null;MARK=null;ITG=0;NWRG=0;ELLG=0;${t.ix?"IX.pos={};ixFields();":""}
${t.sidebar?bd:gd}
 if(CBAR)contentH+=T.spc>=0?86:84;
${t.modal?` if(MODAL)layModalOverlay();
`:""} hits=hits.filter(function(h){return !(h.n&&h.n.dis)});hits.sort(function(a,b){return (a.fo!==undefined?a.fo:(a.n.fo||0))-(b.fo!==undefined?b.fo:(b.n.fo||0))});${t.modal?"if(MODAL)hits=hits.filter(function(h){return h.modal});":""}if(focusIdx>=hits.length)focusIdx=hits.length-1;firstInput=-1;for(var fi=0;fi<hits.length;fi++){if(hits[fi].kind==='in'){firstInput=fi;break}}${e?"buildEdit();":""}
${t.sticky?" HDRH=0;for(var hi3=0;hi3<items.length;hi3++){var it3=items[hi3];if(it3.st===1){var bb3=itBounds(it3);if(bb3[1]>HDRH)HDRH=bb3[1]}}":""}
 if(document.body.style&&document.body.style.setProperty)document.body.style.setProperty('--kh',contentH+'px');
${t.data?` syncDataPanels();
`:""} SY=window.scrollY||0}
${t.sidebar?`function laySidebar(n,x,w,y){
 var sy=y+14,sv=FG;FG=T.sbFg;
 for(var i=0;i<n.c.length;i++){var c=n.c[i];
  if(c.t==='h'){sy=addText(c.x,{s:T.h3.s,b:T.h3.w,c:T.sbFg,a:'left',lh:T.h3.lh,ls:T.h3.ls,tr:T.h3.tr,hd:1},x+20,w-40,sy+8,8${a})}
  else if(c.t==='a'){var lh=T.base+16;items.push({k:'slink',x:x,y:sy,w:w,h:lh,txt:c.x,act:c.act?1:0,font:font(T.base-1,c.act?1:0)${a}});hits.push({x:x,y:sy,w:w,h:lh,kind:'a',n:c});sy+=lh}
  else{sy=lay(c,x+20,w-40,sy)}
 }
 FG=sv;return sy+10}
function laySidebarRow(n,x,w,y){
 var mark=items.length;
 items.push({k:'sbbar',x:x,y:y,w:w,h:48,open:n.open?1:0,txt:'Chapters'});
 hits.push({x:x,y:y,w:w,h:48,kind:'sbmenu',n:n});
 var sy=y+48;
 if(n.open){var sv=FG;FG=T.sbFg;sy+=6;
  for(var i=0;i<n.c.length;i++){var c=n.c[i];
   if(c.t==='h'){sy=addText(c.x,{s:T.h3.s,b:T.h3.w,c:T.sbFg,a:'left',lh:T.h3.lh,ls:T.h3.ls,tr:T.h3.tr,hd:1},x+20,w-40,sy+8,8${a})}
   else if(c.t==='a'){var lh=T.base+18;items.push({k:'slink',x:x,y:sy,w:w,h:lh,txt:c.x,act:c.act?1:0,font:font(T.base-1,c.act?1:0)${a}});hits.push({x:x,y:sy,w:w,h:lh,kind:'a',n:c});sy+=lh}
   else{sy=lay(c,x+20,w-40,sy)}
  }
  FG=sv;sy+=8;
 }
 items.splice(mark,0,{k:'band',x:x,y:y,w:w,h:sy-y,bg:T.sbBg,r:6});
 return sy+10}
`:""}
${t.columns?`${t.columns?`function eqBands(mark,maxY,topY,cx0,cw0){for(var i=mark;i<items.length;i++){var it=items[i];if((it.k==='band'||it.k==='bgimg')&&it.y<=topY+4&&it.y+it.h<maxY&&(cx0===undefined||(Math.abs(it.x-cx0)<0.6&&Math.abs(it.w-cw0)<0.6))){it.h=maxY-it.y;break}}}
`:""}${t.columns?`function layColumns(n,x,w,y,st){var svIC=INCOL;INCOL=1;var r=layColumnsIn(n,x,w,y,st);INCOL=svIC;return r}
function shiftItems(mark,hmark,dx,dy){for(var i=mark;i<items.length;i++){var it=items[i];if(it.x!==undefined)it.x+=dx;if(it.y!==undefined)it.y+=dy;if(it.lines){for(var j=0;j<it.lines.length;j++){var L=it.lines[j];if(L.x!==undefined)L.x+=dx;if(L.y!==undefined)L.y+=dy;if(L.runs){for(var r=0;r<L.runs.length;r++)L.runs[r].x+=dx}}}if(it.cells){for(var c=0;c<it.cells.length;c++)it.cells[c].x+=dx}}for(var h=hmark;h<hits.length;h++){hits[h].x+=dx;hits[h].y+=dy}}
function shiftRange(mark,end,hmark,hend,dx,dy){for(var i=mark;i<end;i++){var it=items[i];if(it.x!==undefined)it.x+=dx;if(it.y!==undefined)it.y+=dy;if(it.lines){for(var j=0;j<it.lines.length;j++){var L=it.lines[j];if(L.x!==undefined)L.x+=dx;if(L.y!==undefined)L.y+=dy;if(L.runs){for(var r=0;r<L.runs.length;r++)L.runs[r].x+=dx}}}if(it.cells){for(var c=0;c<it.cells.length;c++)it.cells[c].x+=dx}}for(var h=hmark;h<hend;h++){hits[h].x+=dx;hits[h].y+=dy}}
function measureRight(mark){var mx=0;for(var i=mark;i<items.length;i++){var it=items[i];if(it.k==='tx'){cx.font=it.font;cx.letterSpacing=(it.ls||0)+'px';for(var j=0;j<it.lines.length;j++){var r=it.lines[j].x+cx.measureText(it.lines[j].s).width;if(r>mx)mx=r}}else if(it.k==='txr'){for(var j2=0;j2<it.lines.length;j2++){var runs=it.lines[j2].runs;for(var r2=0;r2<runs.length;r2++){var rr2=runs[r2].x+runs[r2].w;if(rr2>mx)mx=rr2}}}else if(it.x!==undefined&&it.w!==undefined){var r3=it.x+it.w;if(r3>mx)mx=r3}}return mx}
function colWidths(n,w,gap,st){var cnt=n.c.length;var ratios=st&&st.ratios?st.ratios.split(',').map(function(t){return t.trim()}):null;var widths=[],fixed=0,frTot=0,autos=0;for(var i=0;i<cnt;i++){var r=ratios&&ratios[i]?ratios[i]:'1fr';if(/px$/.test(r)){widths.push(parseFloat(r));fixed+=parseFloat(r)}else if(r==='auto'){widths.push(-1);autos++}else{var fv=parseFloat(r)||1;widths.push(fv);frTot+=fv}}var rem=w-gap*(cnt-1)-fixed;for(var j=0;j<cnt;j++){if(widths[j]===-1)widths[j]=autos?rem/autos:rem;else if(ratios&&/fr$/.test(ratios[j]||''))widths[j]=rem*widths[j]/(frTot||1);else if(!ratios)widths[j]=rem/cnt}return widths}
function layColumnsIn(n,x,w,y,st){var gap=(st&&st.gap!==undefined)?st.gap:24,cnt=n.c.length;var ratios=st&&st.ratios?st.ratios.split(',').map(function(t){return t.trim()}):null;var flexRow=0;if(ratios){for(var ri=0;ri<ratios.length;ri++){if(/px$/.test(ratios[ri])||ratios[ri]==='auto')flexRow=1}}
 function stackCols(){var sy=y;for(var si=0;si<cnt;si++){sy=lay(n.c[si],x,w,sy);if(si<cnt-1)sy+=gap}return sy}
 if(flexRow&&ratios&&cnt>=2){var pxSum=0,hasFr=0,hasAutoR=0,smallRow=1;for(var rj2=0;rj2<cnt;rj2++){var rr=ratios[rj2]||'1fr';if(/px$/.test(rr)){pxSum+=parseFloat(rr);if(parseFloat(rr)>80)smallRow=0}else if(rr==='auto'){hasAutoR=1}else{hasFr=1;smallRow=0}}if(!smallRow&&(pxSum+gap*(cnt-1)>w||(W<=760&&hasFr&&hasAutoR)))return stackCols()}
 if(flexRow||W>=760){
  if(W<1024&&!flexRow&&cnt>=2){
   var unequal=0;if(ratios){for(var ui=1;ui<ratios.length;ui++)if(ratios[ui]!==ratios[0])unequal=1}
   if(cnt===2&&unequal){var sy2=y;for(var sj=0;sj<cnt;sj++){sy2=lay(n.c[sj],x,w,sy2);if(sj<cnt-1)sy2+=gap}return sy2}
   if(cnt>=3){var gw2=(w-gap)/2,gy2=y;for(var g2=0;g2<cnt;g2+=2){var gm21=items.length,gb21=lay(n.c[g2],x,gw2,gy2),gm22=items.length,gb22=g2+1<cnt?lay(n.c[g2+1],x+gw2+gap,gw2,gy2):gy2;var gmax2=Math.max(gb21,gb22);eqBands(gm21,gmax2,gy2,x,gw2);eqBands(gm22,gmax2,gy2,x+gw2+gap,gw2);gy2=gmax2;if(g2+2<cnt)gy2+=gap}return gy2}
  }
  var widths=colWidths(n,w,gap,st),maxY=y,marks=[],hmarks=[],ends=[],hends=[],bots=[];
  if(st&&st.jus==='space-between'&&cnt===2){
   var m1=items.length,hm1=hits.length;var b1=lay(n.c[0],x,w,y);var e1=items.length,he1=hits.length;var nat1=measureRight(m1)-x;
   var m2=items.length,hm2=hits.length;var b2=lay(n.c[1],x,w,y);var e2=items.length,he2=hits.length;var nat2=measureRight(m2)-x;
   if(W<=760&&nat1+nat2+gap>w){items.length=m1;hits.length=hm1;return stackCols()}
   shiftRange(m2,e2,hm2,he2,w-nat2,0);
   var va2=st.va;var mY=Math.max(b1,b2);
   if(va2==='center'||va2==='bottom'){var d1=va2==='center'?(mY-b1)/2:(mY-b1),d2=va2==='center'?(mY-b2)/2:(mY-b2);if(d1)shiftRange(m1,e1,hm1,he1,0,d1);if(d2)shiftRange(m2,e2,hm2,he2,0,d2)}
   return mY}
  var autoNat={};
  if(ratios){var hasAuto=0;for(var ai=0;ai<cnt;ai++)if(ratios[ai]==='auto')hasAuto=1;
   if(hasAuto){var fixed2=0,frTot2=0,autoSum=0;
    for(var aj=0;aj<cnt;aj++){var rj=ratios[aj]||'1fr';if(/px$/.test(rj))fixed2+=parseFloat(rj);else if(rj!=='auto')frTot2+=parseFloat(rj)||1}
    for(var ak=0;ak<cnt;ak++){if(ratios[ak]!=='auto')continue;var am=items.length,ahm=hits.length;var avail=frTot2>0?w:Math.max(40,w-fixed2-gap*(cnt-1)-autoSum);var ab=lay(n.c[ak],x,avail,y);var ae=items.length,ahe=hits.length;var anw=Math.min(avail,Math.max(0,measureRight(am)-x));autoNat[ak]={mark:am,hmark:ahm,end:ae,hend:ahe,bot:ab,w:anw};autoSum+=anw}
    var rem2=w-gap*(cnt-1)-fixed2-autoSum;
    for(var al=0;al<cnt;al++){var rl=ratios[al]||'1fr';if(/px$/.test(rl))widths[al]=parseFloat(rl);else if(rl==='auto')widths[al]=autoNat[al].w;else widths[al]=frTot2?rem2*(parseFloat(rl)||1)/frTot2:rem2}}}
  var cxp=x,xs=[];
  for(var i=0;i<cnt;i++){xs.push(cxp);if(autoNat[i]){marks.push(autoNat[i].mark);hmarks.push(autoNat[i].hmark);ends.push(autoNat[i].end);hends.push(autoNat[i].hend);bots.push(autoNat[i].bot);if(autoNat[i].bot>maxY)maxY=autoNat[i].bot;if(cxp>x)shiftRange(autoNat[i].mark,autoNat[i].end,autoNat[i].hmark,autoNat[i].hend,cxp-x,0);cxp+=widths[i]+gap;continue}marks.push(items.length);hmarks.push(hits.length);var cy=lay(n.c[i],cxp,widths[i],y);ends.push(items.length);hends.push(hits.length);bots.push(cy);if(cy>maxY)maxY=cy;cxp+=widths[i]+gap}
  for(var e3=0;e3<cnt;e3++){var cva=(n.c[e3].st&&n.c[e3].st.va)||(st?st.va:null);if(cva==='center'||cva==='bottom'){var dy3=cva==='center'?(maxY-bots[e3])/2:(maxY-bots[e3]);if(dy3)shiftRange(marks[e3],ends[e3],hmarks[e3],hends[e3],0,dy3)}else eqBands(marks[e3],maxY,y,xs[e3],widths[e3])}
  return maxY}
 var allFixed=cnt>=2;for(var f0=0;f0<cnt;f0++){if(!(n.c[f0].st&&n.c[f0].st.wpx))allFixed=0}if(allFixed){var fx=x,fy=y,rowB=y,rowFirst=-1,rowFirstW=0;for(var f1=0;f1<cnt;f1++){var fw=Math.min(n.c[f1].st.wpx,w);if(fx+fw>x+w&&fx>x){if(rowFirst>=0&&f1===rowFirst+1&&fw<=w*0.66&&rowFirstW<=w*0.66){var tot=rowFirstW+fw+gap,sc=(w-gap)/tot;var w1=Math.max(110,Math.floor(rowFirstW*sc)),w2=Math.max(110,w-gap-w1);var fb1=lay(n.c[rowFirst],x,w1,fy);var fb2=lay(n.c[f1],x+w1+gap,w2,fy);rowB=Math.max(fb1,fb2);fx=x+w;rowFirst=-1;continue}fx=x;fy=rowB+gap;rowFirst=-1}if(fx===x){rowFirst=f1;rowFirstW=fw;fx+=fw+gap;continue}var fb=lay(n.c[f1],fx,fw,fy);if(fb>rowB)rowB=fb;fx+=fw+gap;rowFirst=-1}if(rowFirst>=0){var fb3=lay(n.c[rowFirst],x,rowFirstW,fy);if(fb3>rowB)rowB=fb3}return rowB}var plain4=cnt===4;if(plain4){for(var p0=0;p0<cnt;p0++){var pst=n.c[p0].st;if(pst&&(pst.bg||pst.bd||pst.sh||pst.img))plain4=0}}if(plain4){var gw=(w-gap)/2,gy=y;for(var g1=0;g1<cnt;g1+=2){var gm1=items.length,gb1=lay(n.c[g1],x,gw,gy),gm2=items.length,gb2=g1+1<cnt?lay(n.c[g1+1],x+gw+gap,gw,gy):gy;var gmax=Math.max(gb1,gb2);eqBands(gm1,gmax,gy,x,gw);eqBands(gm2,gmax,gy,x+gw+gap,gw);gy=gmax}return gy}var sy=y;for(var j=0;j<cnt;j++){sy=lay(n.c[j],x,w,sy);if(j<cnt-1)sy+=gap}return sy}`:""}`:""}
${t.carousel||t.img?"function pickAspect(st){var a=null;if(W<=760&&st.aspS)a=st.aspS;else if(W<=1024&&st.aspM)a=st.aspM;else a=st.asp;if(!a)return null;var parts=a.split('/');var aw=parseFloat(parts[0]),ah=parseFloat(parts[1]);return aw>0&&ah>0?[aw,ah]:null}":""}
${t.carousel?`function layCar(n,x,w,y){
 var len=n.slides.length;if(!len)return y;
 if(n.st&&hideMatch(n.st.hide))return y;
 var st=n.st||{},gap=st.gap||18,rad=st.rad!==undefined?st.rad:14;
 var structured=!!(n.slides[0]&&n.slides[0].nm);
 var sw;
 if(st.sw){sw=W<760?Math.min(Math.round(W*0.82),st.sw):st.sw}
 else{var pv=W<760?1:Math.min(n.pv||1,len);sw=(w-gap*(pv-1))/pv}
 var step=sw+gap,totalW=len*sw+(len-1)*gap,maxScroll=Math.max(0,totalW-w);
 var pages,off,page=0;
 if(st.nowrap){pages=Math.max(1,Math.round(maxScroll/step)+1);page=Math.min(pages-1,Math.max(0,n.idx||0));n.idx=page;n.pages=pages;off=Math.min(page*step,maxScroll)}
 else{var idx=((n.idx||0)%len+len)%len;n.idx=idx;off=idx*step;pages=len;page=idx}
 var cid=n._cid||(n._cid=++CIDSEQ);n._off=off;var can=CARAN[cid];var shift=0,basePage=page,animDist=1;
 if(can&&can.wrap&&!RM){var cp=Math.min(1,(performance.now()-can.t0)/450);var target=can.dir*can.dist*step;shift=(can.s0||0)+(target-(can.s0||0))*easeOC(cp);basePage=can.from;animDist=can.dist;if(cp>=1)delete CARAN[cid]}
 else if(can&&!can.wrap&&!RM&&st.nowrap){var cp2=Math.min(1,(performance.now()-can.t0)/450);off=can.from+(off-can.from)*easeOC(cp2);if(cp2>=1)delete CARAN[cid]}
 var bw2=st.bd?bdParse(st.bd).w:0;
 var asp=pickAspect(st),ih,capH,cardH;
 if(structured){ih=asp?Math.round((sw-2*bw2)*asp[1]/asp[0]):(n.h||Math.round(sw*0.72));capH=117.2;cardH=ih+capH+2*bw2}
 else{ih=n.h||Math.round(sw*0.72);capH=88;cardH=ih+capH}
 var cardY=y+(st.padT||0);
 var carRec={n:n,x:x,y:y,w:w,h:cardH+76,m0:0,m1:0,off:0};cars.push(carRec);
 items.push({k:'clip',x:x,y:cardY,w:w,h:cardH});carRec.m0=items.length;
 var j0=st.nowrap?0:-len,j1=st.nowrap?len-1:2*len-1;
 for(var j=j0;j<=j1;j++){var si=st.nowrap?j:((basePage+j)%len+len)%len;var s=n.slides[si];var sx=st.nowrap?x+j*step-off:x+j*step-shift;
  if(sx+sw<x-step||sx>x+w+step)continue;
  items.push({k:'ccard',x:sx,y:cardY,w:sw,h:cardH,bg:st.bg||'',r:rad,bd:st.bd||'',sh:st.sh||0,shx:st.shx||'',hov:st.hov||null,act:st.act||null,foc:st.foc||null});
  items.push({k:'img',x:sx+bw2,y:cardY+bw2,w:sw-2*bw2,h:ih,im:imgFor(pickSrc(s.vars,s.src,sw*DPR)),alt:s.alt,r:Math.max(0,rad-bw2),r4:rad>0?[Math.max(0,rad-bw2),Math.max(0,rad-bw2),0,0]:null,fit:1,pos:1,posx:st.posx!==undefined?st.posx:0.5,posy:st.posy!==undefined?st.posy:0.5});
  if(structured){
   var cy2=cardY+bw2+ih+16;
   cy2=addText(s.nm||'',{s:20.8,b:900,c:FG||T.fg,a:'left',lh:1.1,ls:0.624,tr:1,f:T.h3.f},sx+18,sw-36,cy2,3${e?",s.e":""});
   if(s.rs)cy2=addText(s.rs,{s:15.2,b:700,c:st.resC||'#9fc2ff',a:'left',lh:1.6},sx+18,sw-36,cy2,6);
   var metaY=cy2;
   if(s.dt)addText(s.dt,{s:14.08,b:0,c:st.metaC||'#8fa3cc',a:'left',lh:1.6},sx+18,sw-36,metaY,0);
   if(s.tg){cx.font=font(12,800);cx.letterSpacing='0px';var ttw=cx.measureText(s.tg).width;var tagW=ttw+22;items.push({k:'tag',x:sx+sw-18-tagW,y:metaY,w:tagW,h:27,txt:s.tg,bg:st.tagBg||'rgba(31,170,85,0.18)',bd:st.tagBd||'rgba(31,170,85,0.45)',fg:st.tagC||'#8ff0b3'})}
  }else{
   var cap=s.cap||'',di=cap.indexOf(' \\u2014 '),nm=di>=0?cap.slice(0,di):cap,rest=di>=0?cap.slice(di+3):'';
   var cy3=cardY+ih+12;
   if(nm)cy3=addText(nm,{s:T.base+2,b:1,c:FG||T.fg,a:'left',lh:1.25},sx+16,sw-32,cy3,2${e?",s.e":""});
   if(rest)addText(rest,{s:T.base-2,b:0,c:FG||T.p.c,a:'left',lh:1.35},sx+16,sw-32,cy3,0);
  }
 }
 carRec.m1=items.length;items.push({k:'unclip'});
 var cyy=structured?cardY+cardH+20:y+cardH+14;
 items.push({k:'cbtn',x:x,y:cyy,w:48,h:48,txt:'\\u2039',dis:st.nowrap&&page<=0?1:0,bg:st.btnBg||'',bd:st.btnBd||''});hits.push({x:x,y:cyy,w:48,h:48,kind:'car',n:n,act:'prev'});
 var dx=x+(w-pages*20)/2;
 for(var d=0;d<pages;d++){items.push({k:'cdot',x:dx+d*20+4,y:cyy+18,w:12,h:12,on:d===page?1:0,dc:st.dotC||'',da:st.dotA||''});hits.push({x:dx+d*20,y:cyy+8,w:20,h:32,kind:'car',n:n,act:d})}
 items.push({k:'cbtn',x:x+w-48,y:cyy,w:48,h:48,txt:'\\u203a',dis:st.nowrap&&page>=pages-1?1:0,bg:st.btnBg||'',bd:st.btnBd||''});hits.push({x:x+w-48,y:cyy,w:48,h:48,kind:'car',n:n,act:'next'});
 return structured?cyy+48:cyy+62}
function carAnim(n,from,tgt,dir,dist,s0){n.idx=tgt;if(RM||(from===tgt&&!s0)){layout();draw();return}var cid=n._cid||(n._cid=++CIDSEQ);CARAN[cid]={wrap:1,from:from,dir:dir,dist:dist,s0:s0||0,t0:performance.now()};layout();draw();animKick()}
function carGo(n,d,s0){var len=n.slides.length;if(!len)return;if(n.st&&n.st.nowrap){var pages=n.pages||1;carSet(n,Math.min(pages-1,Math.max(0,(n.idx||0)+d)))}else{var cur=((n.idx||0)%len+len)%len;var tgt=(((cur+d)%len)+len)%len;carAnim(n,cur,tgt,d>0?1:-1,1,s0||0)}}`:""}
${t.carousel?"function carPause(){for(var i=0;i<cars.length;i++){var c=cars[i];c.n.foc=(focusIdx>=0&&hits[focusIdx]&&hits[focusIdx].kind==='car'&&hits[focusIdx].n===c.n)?1:0}}":""}
function pillMetrics(n){var fs=(W<=760&&n.szS)?n.szS:(n.sz||T.base);var wt=n.wt!==undefined?n.wt:800;cx.font=font(fs,wt,n.f);cx.letterSpacing='0px';var tw=cx.measureText(xf(n.x,TR)).width;var icg=n.icg!==undefined?n.icg:12.4;if(n.pad||n.sz||n.ic||n.minw){var bdw=n.bd?bdParse(n.bd).w:0;var pad=n.pad||[14,26,14,26];var icw=n.ic?(n.ics||17):0;var w2=pad[3]+pad[1]+2*bdw+icw+(n.ic?icg:0)+tw;var h2=fs*1.6+pad[0]+pad[2]+2*bdw;if(n.minw)w2=Math.max(w2,n.minw);return{w:w2,h:h2,fs:fs,tw:tw,icw:icw,icg:icg,wt:wt,f:n.f,pad:pad,bdw:bdw}}return{w:tw+44,h:Math.max(48,T.base+26),fs:T.base,tw:tw,icw:0,icg:icg,wt:wt,f:n.f,pad:[0,22,0,22],bdw:n.bd?bdParse(n.bd).w:0}}
function btnMetrics(n){var fs=(W<=760&&n.szS)?n.szS:(n.sz||T.base);var wt=n.wt!==undefined?n.wt:800;cx.font=font(fs,wt,n.f);cx.letterSpacing='0px';var tw=cx.measureText(n.x).width;var icg=n.icg!==undefined?n.icg:12.4;if(n.pad||n.sz||n.ic||n.minw){var bdw=n.bd?bdParse(n.bd).w:0;var pad=n.pad||[14,26,14,26];var icw=n.ic?(n.ics||17):0;var w2=pad[3]+pad[1]+2*bdw+icw+(n.ic?icg:0)+tw;var h2=fs*(n.lh||1.6)+pad[0]+pad[2]+2*bdw;if(n.minh)h2=Math.max(h2,n.minh);if(n.minw)w2=Math.max(w2,n.minw);return{w:w2,h:h2,fs:fs,tw:tw,icw:icw,icg:icg,wt:wt,f:n.f,pad:pad,bdw:bdw}}return{w:Math.max(140,tw+56),h:Math.max(48,T.base+30,n.minh||0),fs:T.base,tw:tw,icw:0,icg:icg,wt:wt,f:n.f,pad:[0,28,0,28],bdw:0}}
function pillItem(n,px,py,pw,ph,m,st){return{k:'pill',x:px,y:py,w:pw,h:ph,txt:xf(n.x,TR),font:font(m.fs,m.wt||800,m.f),fs:m.fs,bg:n.bg,fg:n.fg||'#ffffff',r:n.rad!==undefined?n.rad:999,bd:n.bd||'',ic:n.ic?imgFor(n.ic):null,icw:m.icw,icg:m.icg!==undefined?m.icg:12.4,tw:m.tw,shx:n.shx||'',st:st||0,e:n.e,n:n,dis:n.dis||0,hov:n.hov||null,act2:n.act2||null,foc:n.foc||null}}
function btnItem(n,bx,by,bw,bh,m,st){return{k:'btn',x:bx,y:by,w:bw,h:bh,txt:n.x,font:font(m.fs,m.wt||800,m.f),fs:m.fs,dark:n.dark?1:0,bg:n.bg||'',fg:n.fg||'',out:n.out?1:0,pill:n.pill?1:0,rad:n.rad!==undefined?n.rad:-1,bd:n.bd||'',ic:n.ic?imgFor(n.ic):null,icw:m.icw,icg:m.icg!==undefined?m.icg:12.4,tw:m.tw,shx:n.shx||'',st:st||0,e:n.e,n:n,dis:n.dis||0,hov:n.hov||null,act2:n.act2||null,foc:n.foc||null}}
${t.chips?`function isChip(c){return (c.t==='a'&&!c.full&&(c.bg||c.inl))||(c.t==='btn'&&c.inl&&!c.full)}
function chipW(c){if(c.t==='a'&&c.bg)return pillMetrics(c).w;if(c.t==='btn')return btnMetrics(c).w;cx.font=font(T.base,1);cx.letterSpacing='0px';return cx.measureText(xf(c.x,TR)).width+8}
function layFlow(run,x,w,y,gap){gap=gap||10;var fx=x,fy=y,rowH=0,rowMark=items.length,rowHmark=hits.length,rowW=0;function centerRow(){if((AL||T.align)==='center'&&rowW>0&&rowW<w)shiftItems(rowMark,rowHmark,(w-rowW)/2,0)}for(var i=0;i<run.length;i++){var c=run[i];var m=c.t==='a'&&c.bg?pillMetrics(c):c.t==='btn'?btnMetrics(c):null;var pw=(c.full||(W<=760&&c.mob&&c.mob.full)||(W>760&&W<=1024&&c.tab&&c.tab.full))?w:Math.min(m?m.w:chipW(c),w),ph=m?m.h:Math.max(48,T.base+26);if(fx+pw>x+w&&fx>x){centerRow();fx=x;fy+=rowH+gap;rowH=0;rowW=0;rowMark=items.length;rowHmark=hits.length}if(c.t==='a'&&c.bg){var it=pillItem(c,fx,fy,pw,ph,m,0);items.push(it);hits.push({x:fx,y:fy,w:pw,h:ph,kind:'a',n:c})}else if(c.t==='a'){var lfs=c.sz||T.linkS,lwt=c.wt!==undefined?c.wt:(c.act?1:T.linkW);items.push({k:'a',x:fx+4,y:fy+(ph-lfs*1.117)/2,w:pw-8,h:lfs+4,txt:c.x,font:font(lfs,lwt),color:FG||c.fg||T.link});hits.push({x:fx,y:fy,w:pw,h:ph,kind:'a',n:c})}else{var bit=btnItem(c,fx,fy,pw,ph,m,0);items.push(bit);hits.push({x:fx,y:fy,w:pw,h:ph,kind:'btn',n:c})}if(ph>rowH)rowH=ph;fx+=pw+gap;rowW=fx-x-gap}centerRow();return fy+rowH+(T.spc>=0?T.spc:14)}`:""}
${t.boxes?`function layKids(n,x,w,y){var cy=y,prevB=y,prevTop=y,laidPrev=0;
 if(n.st&&n.st.wrap){var gap=n.st.gap!==undefined?n.st.gap:10,fx=x,fy=y,rowB=y,rowMark=items.length,rowHmark=hits.length,rowW=0;
  var centerRow=function(end,hend){if((AL||T.align)==='center'&&rowW>0&&rowW<w)shiftRange(rowMark,end,rowHmark,hend,(w-rowW)/2,0)};
  for(var wi=0;wi<n.c.length;wi++){var wc=n.c[wi];var wmark=items.length,whmark=hits.length;var wb=lay(wc,x,w,fy);var wend=items.length,whend=hits.length;var minL=x;for(var qi=wmark;qi<wend;qi++)if(items[qi].x<minL)minL=items[qi].x;var cw2=measureRight(wmark)-minL;
   if(fx>x&&fx+cw2>x+w){centerRow(wmark,whmark);var dy2=(rowB+gap)-fy;shiftRange(wmark,wend,whmark,whend,x-minL,dy2);fx=x;fy=rowB+gap;wb+=dy2;rowMark=wmark;rowHmark=whmark;rowW=cw2;fx=x+cw2+gap;if(wb>rowB)rowB=wb;continue}
   if(fx!==minL)shiftRange(wmark,wend,whmark,whend,fx-minL,0);
   if(wb>rowB)rowB=wb;fx+=cw2+gap;rowW=fx-x-gap}
  centerRow(items.length,hits.length);return rowB}
 for(var i=0;i<n.c.length;i++){var c=n.c[i];
${t.chips?` if(isChip(c)){var run=[c];while(i+1<n.c.length&&isChip(n.c[i+1])){i++;run.push(n.c[i])}if(run.length>=2){cy=layFlow(run,x,w,cy,(n.st&&n.st.gap)||10);prevB=cy;prevTop=cy;laidPrev=1;continue}cy=lay(c,x,w,cy);prevB=cy;prevTop=cy;laidPrev=1;continue}
`:""}
 var mark=items.length,hmark=hits.length,top=cy;
 if(c.st&&c.st.anch==='bottom'&&laidPrev){var anchIn=c.st.anchIn!==undefined?c.st.anchIn:16,anchOff=c.st.anchOff!==undefined?c.st.anchOff:16;var nb2=lay(c,x+anchIn,w-2*anchIn,cy);var dy3=(prevB-anchOff)-nb2;if(dy3)shiftItems(mark,hmark,0,dy3);cy=prevB;continue}
 if(c.st&&c.st.anch==='top'&&laidPrev){var anchIn2=c.st.anchIn!==undefined?c.st.anchIn:16,anchOff2=c.st.anchOff!==undefined?c.st.anchOff:16;lay(c,x+anchIn2,w-2*anchIn2,prevTop+anchOff2);cy=prevB;continue}
 var nb=lay(c,x,w,cy);
 if(c.st&&c.st.mt<0&&laidPrev){var anchor=prevB-30;if(nb>anchor){var dy=anchor-nb;var newTop=top+c.st.mt+dy;if(newTop<prevTop+8)dy+=(prevTop+8-newTop);shiftItems(mark,hmark,0,dy);nb+=dy}cy=Math.max(prevB,nb)}
 else{cy=nb}
 prevTop=top;prevB=cy;laidPrev=1;
}return cy}
function navWidthOf(n){var tot=0,cnt=0;for(var i=0;i<n.c.length;i++){var c=n.c[i];if(c.t==='a'){if(c.bg){tot+=pillMetrics(c).w}else{cx.font=font(T.linkS,T.linkW);cx.letterSpacing='0px';tot+=cx.measureText(c.x).width+24}cnt++}}if(cnt>1)tot+=4*(cnt-1);return tot}
function layHeaderExact(n,x,w,y0){
 var H0=T.hdrH,compact=W<=400,mobile=W<900;
 var imgN=null,hN=null,navN=null,pillN=null,others=[];
 for(var i=0;i<n.c.length;i++){var c=n.c[i];if(c.t==='img'&&!imgN)imgN=c;else if(c.t==='box'&&c.k==='nav')navN=c;else if(c.t==='a'&&c.bg)pillN=c;else if(c.t==='h'&&!hN)hN=c;else others.push(c)}
 var imgW=imgN?Math.min(imgN.w||46,80):0;if(compact&&imgW)imgW=40;
 if(imgN)lay(imgN,x,imgW,y0+(H0-imgW)/2);
 var tx=x+(imgW?imgW+12:0);
 var brandS=compact?16.8:T.brand.s,strongLh=brandS*T.brand.lh,smallLh=0;
 for(var o=0;o<others.length;o++){var ost=others[o].st;if(ost&&ost.sz)smallLh=ost.sz*(ost.lh||1.05)}
 var avail=w-(tx-x);if(mobile)avail-=56;
${t.hdrExact?` var hdrText=function(n){var t=n.x||'';if(n.c)for(var ci=0;ci<n.c.length;ci++)t+=hdrText(n.c[ci]);return t};
 var effS=W<760?Math.max(20,Math.round(brandS*0.55)):brandS;
 if(hN){cx.font=font(effS,T.brand.w);cx.letterSpacing=((T.brand.ls||0)+(T.brand.lse||0)*effS)+'px';var bw=cx.measureText(hN.x.toUpperCase()).width;cx.letterSpacing='0px';if(bw>avail&&bw>0)effS=Math.max(12,effS*avail/bw);brandS=effS;strongLh=brandS*T.brand.lh}
 for(var o3=0;o3<others.length;o3++){var on=others[o3],ost2=on.st;if(ost2&&ost2.sz){if(!ost2._sz0)ost2._sz0=ost2.sz;cx.font=font(ost2._sz0,ost2.w||700);cx.letterSpacing=((ost2.ls||0)+(ost2.lse||0)*ost2._sz0)+'px';var ow=cx.measureText(hdrText(on).toUpperCase()).width;cx.letterSpacing='0px';ost2.sz=ow>avail&&ow>0?Math.max(8,ost2._sz0*avail/ow):ost2._sz0;smallLh=ost2.sz*(ost2.lh||1.05)}}
`:""}
 var by=y0+(H0-(strongLh+smallLh))/2;
 if(hN){var bst={s:brandS,b:T.brand.w,c:FG||T.hdrFg,a:'left',lh:T.brand.lh,ls:T.brand.ls,lse:T.brand.lse,tr:1,f:T.brand.f||T.h3.f,hd:0};var szSave=SZ;SZ=0;${t.accent?"by=hN.ac?addRichText(hN.x,hN.ac,bst,tx,avail,by,0):addText(hN.x,bst,tx,avail,by,0);":"by=addText(hN.x,bst,tx,avail,by,0);"}SZ=szSave}
 for(var o2=0;o2<others.length;o2++)by=lay(others[o2],tx,avail,by);
 var bandH=H0+(T.hdrBd?1:0);
 if(!mobile){
  var pm=pillN?pillMetrics(pillN):null,pillW=pm?(pillN.wpx?Math.min(pillN.wpx,w):pm.w):0,pillX=x+w-pillW;
  if(navN){var navW=navWidthOf(navN),linkH=T.linkS*T.linkLh+24;lay(navN,pillN?pillX-18-navW:x+w-navW,navW,y0+(H0-linkH)/2)}
  if(pillN){items.push(pillItem(pillN,pillX,y0+(H0-pm.h)/2,pillW,pm.h,pm,0));hits.push({x:pillX,y:y0+(H0-pm.h)/2,w:pillW,h:pm.h,kind:'a',n:pillN})}
  return y0+bandH}
 items.push({k:'burger',x:x+w-48,y:y0+(H0-48)/2,w:48,h:48,open:n.open?1:0,fg:FG||T.hdrFg});
 hits.push({x:x+w-48,y:y0+(H0-48)/2,w:48,h:48,kind:'menu',n:n});
 if(!n.open)return y0+bandH;
 var py=y0+bandH;
 items.push({k:'band',x:x,y:py,w:w,h:1,bg:'rgba(255,255,255,0.14)',r:0});
 py+=8;
 var links=navN?navN.c:[];
 for(var li=0;li<links.length;li++){var lc=links[li];if(lc.t!=='a')continue;
  if(lc.bg){var lpm=pillMetrics(lc);items.push(pillItem(lc,x,py,w,lpm.h,lpm,0));hits.push({x:x,y:py,w:w,h:lpm.h,kind:'a',n:lc});py+=lpm.h+10}
  else{items.push({k:'a',x:x+6,y:py+(48-T.base*1.117)/2,w:w-12,h:T.base+4,txt:lc.x,font:font(T.base,700),color:lc.act?'#ffffff':(FG||lc.fg||T.link),nav:1});hits.push({x:x,y:py,w:w,h:48,kind:'a',n:lc});items.push({k:'band',x:x,y:py+47,w:w,h:1,bg:'rgba(255,255,255,0.06)',r:0});py+=48}}
 py+=14;
 return py}
${t.menu?`function layHeaderMobile(n,x,w,y){
 var imgOff=0,imgB=y,by=y,navC=null;
 for(var i=0;i<n.c.length;i++)if(n.c[i].t==='box'&&n.c[i].k==='nav')navC=n.c[i];
 for(var i2=0;i2<n.c.length;i2++){var c=n.c[i2];
  if(c.t==='img'&&!imgOff){var iw3=Math.min(c.w||46,80);imgB=lay(c,x,iw3,y)-14;imgOff=iw3+12;continue}
  if(c===navC)continue;
  if(c.t==='a'&&c.bg)continue;
  if(c.t==='h'){var avail=w-imgOff-58;cx.font=font(T.h3.s,T.h3.w);cx.letterSpacing=(T.h3.ls||0)+'px';var tw=cx.measureText(xf(c.x,T.h3.tr)).width;var s=T.h3.s;if(tw>avail&&tw>0)s=Math.max(13,Math.floor(s*avail/tw));by=c.ac?addRichText(c.x,c.ac,{s:s,b:T.h3.w,c:FG||T.hdrFg,a:'left',lh:1.15,ls:T.h3.ls,tr:T.h3.tr,hd:1},x+imgOff,avail,by,2${e?",(c.e===undefined?-1:c.e)":""}):addText(c.x,{s:s,b:T.h3.w,c:FG||T.hdrFg,a:'left',lh:1.15,ls:T.h3.ls,tr:T.h3.tr},x+imgOff,avail,by,2${e?",(c.e===undefined?-1:c.e)":""});continue}
  by=lay(c,x+imgOff,w-imgOff-58,by);
 }
 var bot=Math.max(by,imgB,y+48);
 items.push({k:'burger',x:x+w-46,y:y+2,w:46,h:46,open:n.open?1:0,fg:FG||T.hdrFg});
 hits.push({x:x+w-46,y:y+2,w:46,h:46,kind:'menu',n:n});
 if(!n.open)return bot;
 var py=bot+12,mark=items.length;
 var nlinks=navC?navC.c:[];
 for(var li=0;li<nlinks.length;li++){var lc=nlinks[li];
  if(lc.t==='a'&&lc.bg){var ph=Math.max(48,T.base+26);items.push({k:'pill',x:x+12,y:py,w:w-24,h:ph,txt:lc.x,font:font(T.base,1),bg:lc.bg,fg:lc.fg||'#ffffff',r:lc.rad!==undefined?lc.rad:999,bd:lc.bd||''${e?",e:(lc.e===undefined?-1:lc.e)":""}});hits.push({x:x+12,y:py,w:w-24,h:ph,kind:'a',n:lc});py+=ph+10}
  else if(lc.t==='a'){cx.font=font(T.base,lc.act?1:0);cx.letterSpacing='0px';var ltw=cx.measureText(lc.x).width;if(lc.act)items.push({k:'navact',x:x+4,y:py,w:w-8,h:44});items.push({k:'a',x:x+14,y:py+13,w:ltw,h:T.base+4,txt:lc.x,font:font(T.base,lc.act?1:0),color:FG||lc.fg||T.hdrFg,nav:1${e?",e:(lc.e===undefined?-1:lc.e)":""}});hits.push({x:x,y:py,w:w,h:44,kind:'a',n:lc});items.push({k:'div',x:x+12,y:py+44,w:w-24});py+=46}
  else py=lay(lc,x+12,w-24,py);
 }
 for(var pi=0;pi<n.c.length;pi++){var pc=n.c[pi];if(pc.t==='a'&&pc.bg){var ph2=Math.max(48,T.base+26);items.push({k:'pill',x:x+12,y:py,w:w-24,h:ph2,txt:pc.x,font:font(T.base,1),bg:pc.bg,fg:pc.fg||'#ffffff',r:pc.rad!==undefined?pc.rad:999,bd:pc.bd||''${e?",e:(pc.e===undefined?-1:pc.e)":""}});hits.push({x:x+12,y:py,w:w-24,h:ph2,kind:'a',n:pc});py+=ph2+10}}
 items.splice(mark,0,{k:'band',x:x,y:bot+6,w:w,h:py-bot-4,bg:'rgba(255,255,255,0.05)',r:12,bd:'1px solid rgba(255,255,255,0.14)'});
 return py+4;
}
`:""}`:""}${t.callbar?`function layCallbar(n,x,w,y){if(W>=(T.hdrH>0?901:760))return y;CBAR=1;var acts=[];for(var i=0;i<n.c.length;i++){var c=n.c[i];if(c.t==='a'||c.t==='btn')acts.push(c)}var bh=73,by=H-bh;items.push({k:'cbar',x:0,y:by,w:W,h:bh,st:2});var cnt=Math.max(1,acts.length),sw=(W-24-(cnt-1)*10)/cnt;for(var j=0;j<acts.length;j++){var a=acts[j],ax=12+j*(sw+10);if(a.t==='a'){var cm=pillMetrics(a);var cit=pillItem(a,ax,by+11,sw,52,cm,2);cit.r=a.rad!==undefined?a.rad:T.cbR;cit.fs=T.cbS;cit.font=font(T.cbS,800);items.push(cit);hits.push({x:ax,y:by+11,w:sw,h:52,kind:'a',n:a,st:1})}else{var bm2=btnMetrics(a);var bit2=btnItem(a,ax,by+11,sw,52,bm2,2);bit2.rad=T.cbR;bit2.fs=T.cbS;bit2.font=font(T.cbS,800);items.push(bit2);hits.push({x:ax,y:by+11,w:sw,h:52,kind:'btn',n:a,st:1})}}return y}
`:""}${t.menu||t.sidebar?`function closeMenus(nodes){var closed=0;for(var i=0;i<nodes.length;i++){var n=nodes[i];if(n.t==='box'){if(n.open){n.open=0;closed=1}if(closeMenus(n.c))closed=1}if(n.t==='form'&&closeMenus(n.c))closed=1}return closed}
`:""}
${t.ix?`function lay(n,x,w,y){if(ixHidden(n))return y;if(n.sif&&!sifMatch(n.sif))return y;if(n.id)IX.pos[n.id]=y;var m0=items.length;var r=layCore(n,x,w,y);if(n.rev){for(var ri=m0;ri<items.length;ri++){items[ri].rv=n.rev;items[ri].rvY=y;items[ri].rvB=r;items[ri].rvO=n.rvd||0}}return r}
function layCore(n,x,w,y){`:"function lay(n,x,w,y){"}
 if(n.hide&&hideMatch(n.hide))return y;
 if(n.t==='h'){var st=HDR&&n.l===1?T.h3:n.l===1?T.h1:n.l===2?T.h2:T.h3;if(hideMatch(st.hide))return y;var hsz=n.sz!==undefined?(W<=760&&n.szS!==undefined?n.szS:n.sz):st.s;var hst={s:hsz,b:n.wt!==undefined?n.wt:st.w,c:n.fg||FG||st.c,a:n.al||AL||st.a,lh:st.lh,ls:st.ls,lse:st.lse,tr:st.tr,hd:1,f:n.fnt||st.f,cl:n.sz!==undefined?null:st.cl,stk:st.stk,it:st.it,szS:n.sz!==undefined?n.szS:st.szS,nwr:st.nwr,ell:st.ell};${t.accent?`if(n.ac)return addRichText(n.x,n.ac,hst,x,w,y+(n.mt!==undefined?n.mt:st.mt),n.mb!==undefined?n.mb:st.mb${i});`:""}return addText(n.x,hst,x,w,y+(n.mt!==undefined?n.mt:st.mt),n.mb!==undefined?n.mb:st.mb${i})}
 if(n.t==='p'){var ps=n.tx?T.tx:T.p;if(hideMatch(ps.hide))return y;var pst={s:ps.s,b:ps.w,c:FG||ps.c,a:AL||ps.a,lh:ps.lh,ls:ps.ls,lse:ps.lse,tr:ps.tr,f:ps.f,stk:ps.stk,it:ps.it,szS:ps.szS,nwr:ps.nwr,ell:ps.ell};${t.accent?`if(n.ac)return addRichText(n.x,n.ac,pst,x,w,y+ps.mt,ps.mb${i});`:""}return addText(n.x,pst,x,w,y+ps.mt,ps.mb${i})}
 if(n.t==='li'){var lfs=SZ||T.p.s;if(MARK==='check'){var clh=lfs*1.6;items.push({k:'check',x:x,y:y+1});var cst={s:lfs,b:T.p.w,c:FG||T.p.c,a:'left',lh:1.6,ls:LS||T.p.ls,tr:TR||T.p.tr};${t.accent?`if(n.ac)return addRichText(n.x,n.ac,cst,x+38,w-38,y,12${i});`:""}return addText(n.x,cst,x+38,w-38,y,12${i})}var f=font(lfs,T.p.w),lh=Math.round(lfs*1.35),lines=wrap(xf(n.x,TR||T.p.tr),f,w-20,LS||T.p.ls),out=[];for(var i=0;i<lines.length;i++)out.push({s:lines[i],x:x+20,y:y+i*lh});items.push({k:'tx',lines:[{s:'\\u2022',x:x,y:y}],font:f,color:FG||T.link,ls:0});${t.accent?`if(n.ac){var lst={s:lfs,b:T.p.w,c:FG||T.p.c,a:'left',lh:1.35,ls:LS||T.p.ls,tr:TR||T.p.tr};return addRichText(n.x,n.ac,lst,x+20,w-20,y,9${i})}`:""}items.push({k:'tx',lines:out,font:f,color:FG||T.p.c,ls:LS||T.p.ls${i}});return y+lines.length*lh+9}
${t.code?` if(n.t==='code'){var cs=n.sz||T.codeS;if(w<760&&n.szS)cs=n.szS;var cf=cs+'px '+T.mono,clh=Math.round(cs*1.6),cls=String(n.x).split('\\n');cx.font=cf;cx.letterSpacing='0px';var maxw=Math.max(40,w-36),wl=[];for(var ci2=0;ci2<cls.length;ci2++){var ln=cls[ci2];if(cx.measureText(ln).width<=maxw){wl.push(ln);continue}var rest=ln,first=1;while(rest.length){var take=rest.length;while(take>1&&cx.measureText(rest.slice(0,take)).width>maxw)take--;var cut=take;if(take<rest.length){var sp2=rest.lastIndexOf(' ',take);if(sp2>take*0.4)cut=sp2+1}wl.push((first?'':'  ')+rest.slice(0,cut).replace(/\\s+$/,''));rest=rest.slice(cut).replace(/^\\s+/,'');first=0}}var th=n.title?34:0;var ch=wl.length*clh+28+th;items.push({k:'code',x:x,y:y,w:w,h:ch,lines:wl,font:cf,lh:clh,title:n.title||'',hl:n.hl?1:0,th:th${i}});return y+ch+16}
`:""}${t.table?` if(n.t==='table'){var tr2=layTable(n,x,w,y);return tr2}
`:""}${t.carousel?` if(n.t==='car'){var cr2=layCar(n,x,w,y);return cr2}
`:""}
 if(n.t==='a'){
${t.pill?`  if(n.bg){var m=pillMetrics(n),ef=n.full||(W<=760&&n.mob&&n.mob.full)||(W>760&&W<=1024&&n.tab&&n.tab.full),pw=ef?w:(n.wpx?Math.min(n.wpx,w):m.w),ph=m.h,px=alignX(AL||T.align,x,w,pw);items.push(pillItem(n,px,y,pw,ph,m,0));hits.push({x:px,y:y,w:pw,h:ph,kind:'a',n:n});return y+ph+(T.spc>=0?T.spc:14)}
`:""}
  y+=(n.mt||0);var lfs=(W<=760&&n.szS)?n.szS:(n.sz||T.linkS),lwt=n.wt!==undefined?n.wt:(n.act?1:T.linkW),llh=n.lh||T.linkLh;var f2=font(lfs,lwt,n.f);var lls=n.lse?n.lse*lfs:(n.ls||0);cx.font=f2;cx.letterSpacing=lls+'px';var tw=cx.measureText(n.x).width,ax=alignX(AL||T.p.a,x,w,tw);var ldy=(lfs*llh-lfs*1.117)/2;items.push({k:'a',x:ax,y:y+ldy,w:tw,h:lfs+4,txt:n.x,font:f2,ls:lls,uline:(n.ul!==undefined?n.ul:T.linkU),color:FG||n.fg||T.link${i}});hits.push({x:ax,y:y,w:tw,h:lfs*llh,kind:'a',n:n});if(T.spc>=0||n.mb!==undefined||T.linkMb>=0)return y+lfs*llh+(n.mb!==undefined?n.mb:(T.linkMb>=0?T.linkMb:0));return y+T.p.s+16}
 if(n.t==='btn'){y+=(n.mt||0);var bm=btnMetrics(n),ef2=n.full||(W<=760&&n.mob&&n.mob.full)||(W>760&&W<=1024&&n.tab&&n.tab.full),bw=ef2?w:(n.wpx?Math.min(n.wpx,w):bm.w),bh=bm.h,bx=alignX(AL||T.align,x,w,bw);items.push(btnItem(n,bx,y,bw,bh,bm,0));hits.push({x:bx,y:y,w:bw,h:bh,kind:'btn',n:n});return y+bh+(n.mb!==undefined?n.mb:(T.spc>=0?T.spc:18))}
${t.img?" if(n.t==='img'){var iw,ih,nw0=n.nw||0,nh0=n.nh||0;if(!nw0){var im0=imgFor(n.src);nw0=im0._kw||im0.naturalWidth;nh0=im0._kh||im0.naturalHeight}var asp2=pickAspect(n),ew=(W<=760&&n.wS)?n.wS:n.w,eh=(W<=760&&n.hS)?n.hS:n.h;if(asp2){iw=ew?Math.min(ew,w):w;ih=iw*asp2[1]/asp2[0]}else if(n.fit){iw=ew?Math.min(ew,w):w;ih=eh;if(W<760&&!n.hS)ih=Math.min(ih,Math.round(iw*1.2))}else{if(ew){iw=Math.min(ew,w)}else if(nw0){iw=Math.min(nw0,w)}else{iw=Math.min(w,640)}if(eh){ih=eh*(iw/(ew||iw))}else if(nw0){ih=iw*nh0/nw0}else{ih=Math.min(360,iw*0.5625)}}var im=imgFor(pickSrc(n.vars,n.src,iw*DPR));items.push({k:'img',x:alignX(AL||T.align,x,w,iw),y:y,w:iw,h:ih,im:im,alt:n.alt,r:n.r||0,r4:n.r4||null,fit:n.fit?1:0,pos:n.pos||0,posx:(W<=760&&n.posSx!==undefined)?n.posSx:(W<=1024&&n.posMx!==undefined)?n.posMx:(n.posx!==undefined?n.posx:0.5),posy:(W<=760&&n.posSy!==undefined)?n.posSy:(W<=1024&&n.posMy!==undefined)?n.posMy:(n.posy!==undefined?n.posy:(n.pos===0?0:n.pos===2?1:0.5)),bd:n.bd||'',shx:n.shx||'',hov:n.hov||null,act2:n.act2||null,foc:n.foc||null,n:n});return y+ih+(T.spc>=0?T.spc:14)}":""}
${t.vid?` if(n.t==='vid'){var vw=Math.min(w,800),vh=vw*0.5625;items.push({k:'vid',x:alignX(T.align,x,w,vw),y:y,w:vw,h:vh,n:n});hits.push({x:alignX(T.align,x,w,vw),y:y,w:vw,h:vh,kind:'vid',n:n});return y+vh+14}
`:""}
 if(n.t==='in'){if(T.spc<0&&!n.hgt&&!n.pad&&!n.sz){var iw2=Math.min(560,w);items.push({k:'tx',lines:[{s:n.name,x:x,y:y}],font:font(T.base-2,1),color:T.fg,ls:0});y+=T.base+2;items.push({k:'in',x:x,y:y,w:iw2,h:40,n:n});var hi=hits.length;hits.push({x:x,y:y,w:iw2,h:40,kind:'in',n:n});if(firstInput<0)firstInput=hi;return y+52}var lfs2=n.ls||T.base-2,llh2=lfs2*1.6;items.push({k:'tx',lines:[{s:n.name,x:x,y:y+(llh2-lfs2*1.117)/2}],font:font(lfs2,800),color:FG||T.fg,ls:0});var iy=y+llh2+7,ih2=n.hgt||(n.type==='TEXTAREA'?130:52);items.push({k:'in',x:x,y:iy,w:w,h:ih2,n:n});var hi2=hits.length;hits.push({x:x,y:iy,w:w,h:ih2,kind:'in',n:n});if(firstInput<0)firstInput=hi2;if(SELN===n&&n.opts){var oy=iy+ih2+4;for(var oi=0;oi<n.opts.length;oi++){hits.push({x:x,y:oy+oi*40,w:w,h:40,kind:'selopt',n:n,val:n.opts[oi]})}}return iy+ih2}
 if(n.t==='form'){if(formY<0)formY=y;var fy=y;if(n.title)fy=addText(n.title,{s:T.h2.s,b:T.h2.w,c:T.h2.c,a:T.h2.a,lh:T.h2.lh,ls:T.h2.ls,tr:T.h2.tr,hd:1},x,w,fy+8,10);if(n.cols===2&&W>=760){var fgap=n.gap||16,fcw=(w-fgap)/2,rowY=fy,rowB=fy,col=0;for(var fi3=0;fi3<n.c.length;fi3++){var fc=n.c[fi3];if(fc.t==='in'&&!fc.full){var fx2=x+col*(fcw+fgap);var fb2=lay(fc,fx2,fcw,rowY);if(fb2>rowB)rowB=fb2;col++;if(col>=2){col=0;rowY=rowB+fgap;rowB=rowY}}else{if(col>0){col=0;rowY=rowB+fgap;rowB=rowY}var fb3=lay(fc,x,w,rowY);rowY=fb3+fgap;rowB=rowY}}fy=col>0?rowB:rowY-fgap}else{for(var i2=0;i2<n.c.length;i2++){fy=lay(n.c[i2],x,w,fy);if(T.spc>=0&&n.c[i2].t==='in')fy+=16}}if(n.msg)fy=addText(n.msg,{s:T.p.s,b:1,c:n.st===2?'#137333':n.st===3?'#d93025':T.p.c,a:'left',lh:1.5},x,w,fy,12);else if(n.done)fy=addText('Thank you! Your message has been received.',{s:T.p.s,b:1,c:'#137333',a:'left',lh:1.5},x,w,fy,12);return fy+(T.spc>=0?T.spc:10)}
${t.quote?` if(n.t==='quote'){var qf='italic '+font(T.p.s,0),qlh=Math.round(T.p.s*1.4),qlines=wrap(n.x,qf,w-20,0),qout=[];for(var qi=0;qi<qlines.length;qi++)qout.push({s:qlines[qi],x:x+16,y:y+qi*qlh});var qh=qlines.length*qlh;items.push({k:'bar',x:x,y:y,w:4,h:qh});items.push({k:'tx',lines:qout,font:qf,color:T.p.c,ls:0});var qy=y+qh+4;if(n.attr)qy=addText('\\u2014 '+n.attr,{s:T.base-2,b:0,c:T.p.c,a:'left',lh:1.5},x+16,w-16,qy,8);return qy+10}
`:""}
${t.data?` if(n.t==='data'){items.push({k:'data',x:x,y:y,w:w,h:n.h});return y+n.h+18}
`:""}${t.tabs?` if(n.t==='tabs'){return layTabs(n,x,w,y)}
`:""}${t.acc?` if(n.t==='acc'){return layAcc(n,x,w,y)}
`:""}${t.modal?` if(n.t==='modal'){return y}
`:""}${t.dyn?` if(n.t==='dyn'){return layDyn(n,x,w,y)}
`:""} if(n.t==='spacer'){return y+n.h}
 if(n.t==='plugin'){var py=y;for(var pi=0;pi<n.ops.length;pi++)py=lay(n.ops[pi],x,w,py);for(var pj=0;pj<n.c.length;pj++)py=lay(n.c[pj],x,w,py);return py}
${t.boxes?` if(n.t==='box'){
${t.callbar?`  if(n.k==='callbar'){return layCallbar(n,x,w,y)}
`:""}
${t.sidebar?`  if(n.k==='sidebar'){return laySidebarRow(n,x,w,y)}
`:""}
${t.nav?`  if(n.k==='nav'&&W<760&&!HDR){var cxp=x,cyp=y+4,rowH=38;for(var ni2=0;ni2<n.c.length;ni2++){var nc=n.c[ni2];if(nc.t==='a'){cx.font=font(T.base-1,nc.act?1:0);cx.letterSpacing='0px';var ctw=cx.measureText(nc.x).width+28;if(cxp+ctw>x+w&&cxp>x){cxp=x;cyp+=rowH+8}items.push({k:'chip',x:cxp,y:cyp,w:ctw,h:rowH,txt:nc.x,font:font(T.base-1,nc.act?1:0),act:nc.act?1:0,fg:FG||nc.fg||T.link,bg:nc.bg||''${e?",e:(nc.e===undefined?-1:nc.e)":""}});hits.push({x:cxp,y:cyp,w:ctw,h:rowH,kind:'a',n:nc});cxp+=ctw+8}else{if(cxp>x){cxp=x;cyp+=rowH+8}cyp=lay(nc,x,w,cyp)}}return cyp+rowH+12}
`:""}  if(n.k==='nav'){
   if(T.spc<0&&!T.hdrH){var f4=font(T.base,0);cx.font=f4;cx.letterSpacing='0px';var tot=0;for(var q=0;q<n.c.length;q++){var qc=n.c[q];if(qc.t==='a')tot+=cx.measureText(qc.x).width+(qc.bg?44+22:22)}var nx=HDR?x+Math.max(0,w-(tot-22)):x+Math.max(0,(w-(tot-22))/2),ny=y+6;for(var i3=0;i3<n.c.length;i3++){var c=n.c[i3];if(c.t==='a'){var tw2=cx.measureText(c.x).width;if(c.bg){var pw2=tw2+44,ph2=Math.max(44,T.base+22);if(nx+pw2>x+w&&nx>x){nx=x;ny+=ph2+8}items.push({k:'pill',x:nx,y:ny-4,w:pw2,h:ph2,txt:c.x,font:font(T.base,1),bg:c.bg,fg:c.fg||'#ffffff',r:c.rad!==undefined?c.rad:999,bd:c.bd||''${a}});hits.push({x:nx,y:ny-4,w:pw2,h:ph2,kind:'a',n:c});nx+=pw2+22}else{if(nx+tw2>x+w&&nx>x){nx=x;ny+=T.base+16}if(c.act&&HDR)items.push({k:'navact',x:nx-8,y:ny-5,w:tw2+16,h:T.base+14});items.push({k:'a',x:nx,y:ny,w:tw2,h:T.base+4,txt:c.x,font:f4,color:FG||c.fg||T.link,nav:1${a}});hits.push({x:nx,y:ny,w:tw2,h:T.base+4,kind:'a',n:c});nx+=tw2+22}}else{ny=lay(c,x,w,ny);nx=x}}return ny+T.base+22}
   var nfs=T.linkS,nwt=T.linkW,nlh=T.linkLh;cx.font=font(nfs,nwt);cx.letterSpacing='0px';var ntot=0,ncnt=0;for(var q2=0;q2<n.c.length;q2++){var qc2=n.c[q2];if(qc2.t==='a'&&!qc2.bg){ntot+=cx.measureText(qc2.x).width+24;ncnt++}else if(qc2.t==='a'){ntot+=pillMetrics(qc2).w;ncnt++}}if(ncnt>1)ntot+=4*(ncnt-1);var nnx=HDR?x+Math.max(0,w-ntot):x+Math.max(0,(w-ntot)/2),nny=y,nboxH=nfs*nlh+24;for(var i4=0;i4<n.c.length;i4++){var nc2=n.c[i4];if(nc2.t==='a'){if(nc2.bg){var npm=pillMetrics(nc2);items.push(pillItem(nc2,nnx,nny+(nboxH-npm.h)/2,npm.w,npm.h,npm,0));hits.push({x:nnx,y:nny,w:npm.w,h:nboxH,kind:'a',n:nc2});nnx+=npm.w+4}else{cx.font=font(nfs,nwt);cx.letterSpacing='0px';var ntw=cx.measureText(nc2.x).width,nbw=ntw+24;if(nc2.act&&HDR)items.push({k:'navact',x:nnx,y:nny,w:nbw,h:nboxH});items.push({k:'a',x:nnx+12,y:nny+(nboxH-nfs*1.117)/2,w:ntw,h:nfs+4,txt:nc2.x,font:font(nfs,nc2.wt!==undefined?nc2.wt:nwt),color:FG||nc2.fg||T.link,nav:1${a}});hits.push({x:nnx,y:nny,w:nbw,h:nboxH,kind:'a',n:nc2});nnx+=nbw+4}}else{nny=lay(nc2,x,w,nny);nnx=x}}return nny+nboxH}
${t.boxst?`  var st=n.st||{};
  if(st.mob&&W<=760)st=Object.assign({},st,st.mob);else if(st.tab&&W>760&&W<=1024)st=Object.assign({},st,st.tab);
  if(hideMatch(st.hide))return y;
  var y0=y+(st.mt||0);
  var bx=x,bw=w;
  if(st.wpx){bw=Math.min(st.wpx,w);bx=alignX(st.al||'left',x,w,bw)}
  else if(st.wch){cx.font=font(st.sz||T.p.s,0,st.f);cx.letterSpacing='0px';bw=Math.min(w,st.wch*cx.measureText('0').width);bx=alignX(st.al||'left',x,w,bw)}
  if(W<=760&&st.wS){bw=Math.min(st.wS,w);bx=alignX(st.al||'left',x,w,bw)}
  var bleed=BL&&(n.k==='header'||n.k==='section'||n.k==='footer')&&(st.bg||st.img);
  if(!bleed&&(st.ml||st.mr)){bx+=(st.ml||0);bw=Math.max(0,bw-(st.ml||0)-(st.mr||0))}
  var ccx=bx,ccw=bw;
  if(bleed){ccx=colX();ccw=colW()}
  var pt=st.pt,pr=st.pr,pb=st.pb,pl=st.pl;
  if(pt===undefined){if(n.k==='header'&&st.bg){pt=10;pb=16;pl=0;pr=0}else if(st.bg||st.img){var isBand=n.k==='section'||n.k==='footer';pt=INCOL?16:(isBand?24:20);pb=INCOL?16:(isBand?24:20);pl=20;pr=20}else{pt=0;pb=0;pl=0;pr=0}}
  var mark=items.length,hmark=hits.length;
  var svFG=FG,svAL=AL,svSZ=SZ,svLS=LS,svTR=TR,svBL=BL,svLSE=LSE,svLH=LHOV,svFNT=FNT,svWT=WTOV,svSTK=STK,svMARK=MARK,svITG=ITG,svNWRG=NWRG,svELLG=ELLG;
  if(st.fg)FG=st.fg;else if(n.k==='header'&&st.bg)FG=T.hdrFg;else if(n.k==='section'&&st.bg&&T.secFg)FG=T.secFg;
  if(st.al)AL=st.al;if(st.sz)SZ=st.sz;if(st.ls)LS=st.ls;if(st.tr)TR=st.tr;
  if(st.lse)LSE=st.lse;if(st.lh)LHOV=st.lh;if(st.f)FNT=st.f;if(st.wt!==undefined)WTOV=st.wt;if(st.tstk)STK=st.tstk;
  if(st.it)ITG=1;if(st.nwr)NWRG=1;if(st.ell)ELLG=1;
  if(W<=760&&st.szS)SZ=st.szS;
  if(W<=760&&st.padS){pt=st.padS[0];pr=st.padS[1];pb=st.padS[2];pl=st.padS[3]}
  if(n.k==='list'&&st.marker)MARK=st.marker;
  BL=n.k==='main'?BL:0;
  var bdp=(typeof bdParse!=='undefined')?bdParse:function(){return{w:0}};
  var bdwA=st.bd?bdp(st.bd).w:0;
  var bdlW=st.bdl?bdp(st.bdl).w:bdwA,bdrW=st.bdr?bdp(st.bdr).w:bdwA,bdtW=st.bdt?bdp(st.bdt).w:bdwA,bdbW=st.bdb?bdp(st.bdb).w:bdwA;
  var cix=ccx+pl+bdlW,ciw=Math.max(0,ccw-pl-pr-bdlW-bdrW);
  var hdrExact=0;
  var by=y0+bdtW+pt;
  if(n.k==='header'&&st.bg&&T.hdrH>0){
   HDR=1;hdrExact=1;by=layHeaderExact(n,cix,ciw,y0);HDR=0;pb=0;
  }else if(n.k==='header'&&st.bg){
   HDR=1;
   var hx=cix,hw=ciw,hy=by,headY=-1,headW=0,imgOff=0,pillW=0,imgB=0;
${t.menu?`   if(W<760&&n.c.some(function(c){return c.t==='box'&&c.k==='nav'})){hy=layHeaderMobile(n,hx,hw,hy);imgB=0}else{
`:""}
   cx.font=font(T.base,1);cx.letterSpacing='0px';
   for(var pwq=0;pwq<n.c.length;pwq++){var pqc=n.c[pwq];if(pqc.t==='a'&&pqc.bg)pillW+=cx.measureText(pqc.x).width+44+18}
   for(var hi2=0;hi2<n.c.length;hi2++){var hc=n.c[hi2];
    if(hc.t==='img'&&headY<0){var iw3=Math.min(hc.w||46,80);var iy3=lay(hc,hx,iw3,hy);imgOff=iw3+12;imgB=iy3-14}
    else if(hc.t==='box'&&hc.k==='nav'&&headY>=0){var navW=hw-imgOff-pillW;cx.font=font(T.base,0);cx.letterSpacing='0px';var nw=0;for(var ni=0;ni<hc.c.length;ni++){if(hc.c[ni].t==='a')nw+=cx.measureText(hc.c[ni].x).width+22}if(headW+nw+40<=navW){var nb=lay(hc,hx+imgOff,navW,headY+22);if(nb>hy)hy=nb}else{hy=lay(hc,hx,hw,hy)}}
    else if(hc.t==='a'&&hc.bg&&headY>=0){cx.font=font(T.base,1);cx.letterSpacing='0px';var pw3=cx.measureText(hc.x).width+44,ph3=T.base+22,px3=hx+hw-pw3,py3=headY+14;items.push({k:'pill',x:px3,y:py3,w:pw3,h:ph3,txt:hc.x,font:font(T.base,1),bg:hc.bg,fg:hc.fg||'#ffffff',r:hc.rad!==undefined?hc.rad:999,bd:hc.bd||''${e?",e:(hc.e===undefined?-1:hc.e)":""}});hits.push({x:px3,y:py3,w:pw3,h:ph3,kind:'a',n:hc});if(py3+ph3>hy)hy=py3+ph3}
    else{var before=hy;hy=lay(hc,hx+imgOff,hw-imgOff,hy);if(hc.t==='h'){headY=before;cx.font=font(T.h3.s,T.h3.w);cx.letterSpacing=(T.h3.ls||0)+'px';headW=cx.measureText(xf(hc.x,T.h3.tr)).width}}
   }
${t.menu?`   }
`:""}   HDR=0;by=Math.max(hy,imgB);
  }else if(n.k==='columns'){
${t.columns?`   by=layColumns(n,cix,ciw,by,st);
`:`   for(var ci=0;ci<n.c.length;ci++)by=lay(n.c[ci],cix,ciw,by);
`}  }else{
   if((n.k==='section'||n.k==='footer')&&!st.bg&&!st.img&&st.pt===undefined){items.push({k:'div',x:cix,y:by+14,w:ciw});by+=34}
${t.boxes?"   by=layKids(n,cix,ciw,by);":"   for(var i4=0;i4<n.c.length;i4++)by=lay(n.c[i4],cix,ciw,by);"}
  }
  var bh=(by-y0)+pb+(hdrExact?0:bdbW);
  if(st.minh)bh=Math.max(bh,st.minh);
  if(st.hpx&&!hdrExact){var ct=1e9,cb=-1e9;for(var ci3=mark;ci3<items.length;ci3++){var bb4=itBounds(items[ci3]);if(bb4[0]<ct)ct=bb4[0];if(bb4[1]>cb)cb=bb4[1]}for(var ch3=hmark;ch3<hits.length;ch3++){if(hits[ch3].y<ct)ct=hits[ch3].y;var hb=hits[ch3].y+hits[ch3].h;if(hb>cb)cb=hb}var span=cb>ct?cb-ct:0;if(bh>st.hpx&&span<=st.hpx){var dy=(st.hpx-span)/2-(ct-y0);if(dy>0){for(var ci4=mark;ci4<items.length;ci4++){items[ci4].y+=dy;if(items[ci4].lines){for(var cj3=0;cj3<items[ci4].lines.length;cj3++)items[ci4].lines[cj3].y+=dy}}for(var ch4=hmark;ch4<hits.length;ch4++)hits[ch4].y+=dy}bh=st.hpx}else if(st.hpx>bh)bh=st.hpx}
  if(st.wfit&&!bleed){var fright=measureRight(mark);bw=Math.min(w,(fright-(bx+pl+bdlW))+pl+pr+bdlW+bdrW);var fbx=alignX(st.al||'left',x,w,bw);if(fbx!==bx){shiftItems(mark,hmark,fbx-bx,0);bx=fbx}}
  FG=svFG;AL=svAL;SZ=svSZ;LS=svLS;TR=svTR;BL=svBL;LSE=svLSE;LHOV=svLH;FNT=svFNT;WTOV=svWT;STK=svSTK;MARK=svMARK;ITG=svITG;NWRG=svNWRG;ELLG=svELLG;
  var bandIt=null;
  if(st.bg||st.img){bandIt={k:st.img?'bgimg':'band',x:bleed?0:bx,y:y0,w:bleed?W:bw,h:bh,bg:st.bg||T.bg,r:bleed?0:(st.rad||0),r4:bleed?null:(st.r4||null),ovf:st.ovf||0,bgsz:st.bgsz||'',bgpx:st.bgpx,bgpy:st.bgpy,bd:st.bd||'',sh:st.sh||0,shx:st.shx||'',glow:st.glow||'',bdl:st.bdl||'',bdr:st.bdr||'',bdt:st.bdt||'',bdb:(n.k==='header'&&T.hdrBd)?T.hdrBd:(st.bdb||''),blur:st.blur||0,hov:st.hov||null,act:st.act||null,foc:st.foc||null,src:st.img||'',ov:st.ov||'',vars:st.vars||null};items.splice(mark,0,bandIt)}
  else if(st.bd||st.sh||st.shx||st.glow||st.bdl||st.bdr||st.bdt||st.bdb||st.hov||st.act||st.foc||st.ovf){bandIt={k:'band',x:bx,y:y0,w:bw,h:bh,bg:'',r:st.rad||0,r4:st.r4||null,ovf:st.ovf||0,bd:st.bd||'',sh:st.sh||0,shx:st.shx||'',glow:st.glow||'',bdl:st.bdl||'',bdr:st.bdr||'',bdt:st.bdt||'',bdb:st.bdb||'',blur:st.blur||0,hov:st.hov||null,act:st.act||null,foc:st.foc||null};items.splice(mark,0,bandIt)}
${t.fx?`  if(n.fx){if(bandIt&&n.fx.px!==undefined&&bandIt.k==='bgimg')bandIt.px=n.fx.px;var fxBleed=BL&&(n.k==='header'||n.k==='section'||n.k==='footer');var fxIt={k:'fxband',x:fxBleed?0:bx,y:y0,w:fxBleed?W:bw,h:bh,r:fxBleed?0:(st.rad||0),fx:n.fx,seed:mark*31+7};items.splice(bandIt?mark+1:mark,0,fxIt)}
`:""}  if(bandIt)bandIt.rng=[mark,items.length-1];
${t.sticky?`  if(st.stk){for(var si2=mark;si2<items.length;si2++)items[si2].st=1;for(var sh2=hmark;sh2<hits.length;sh2++)hits[sh2].st=1}
`:""}  return y0+bh+(st.mb||0)+(T.spc>=0?T.spc:(bleed?0:(INCOL?10:(st.bg||st.img?18:10))))}`:`  var by=y;if(n.k==='section'||n.k==='footer'){items.push({k:'div',x:x,y:by+14,w:w});by+=34}${t.boxes?"by=layKids(n,x,w,by);":"for(var i4=0;i4<n.c.length;i4++)by=lay(n.c[i4],x,w,by);"}return by+10}`}
`:""} return y}
${t.table?`function layTable(n,x,w,y){
 var rows=n.rows,cols=0;for(var r=0;r<rows.length;r++)cols=Math.max(cols,rows[r].length);
 if(!cols)return y;
 var fs=T.base-1,lh=Math.round(fs*1.4),pad=14;
 var nat=[];for(var c0=0;c0<cols;c0++)nat.push(60);
 for(var r2=0;r2<rows.length;r2++){cx.font=font(fs,r2===0?1:0);cx.letterSpacing='0px';for(var c1=0;c1<rows[r2].length;c1++){var mw2=cx.measureText(rows[r2][c1]).width+pad*2;if(mw2>nat[c1])nat[c1]=mw2}}
 var tot=0;for(var c2=0;c2<cols;c2++)tot+=nat[c2];
 var widths=[];for(var c3=0;c3<cols;c3++)widths.push(Math.max(50,Math.floor(nat[c3]/tot*w)));
 var ty=y+8;
 for(var r3=0;r3<rows.length;r3++){
  var cells=[],maxL=1,cx2=x;
  for(var c4=0;c4<cols;c4++){
   var txt=rows[r3][c4]||'',lines=wrap(txt,font(fs,r3===0?1:0),widths[c4]-pad*2,0);
   if(lines.length>maxL)maxL=lines.length;
   cells.push({lines:lines,x:cx2,w:widths[c4]${e?",e:(n.er&&n.er[r3]?n.er[r3][c4]:-1)":""}});cx2+=widths[c4];
  }
  var rh=maxL*lh+20;
  items.push({k:'trow',x:x,y:ty,w:w,h:rh,head:r3===0?1:0,zebra:r3>0&&r3%2===0?1:0,cells:cells,font:font(fs,r3===0?1:0),lh:lh,pad:pad});
  ty+=rh;
 }
 return ty+16}`:""}
${t.data?`var DPANELS=null;
function dataNodesOf(nodes,out){for(var i=0;i<nodes.length;i++){var n=nodes[i];if(n.t==='data')out.push(n);if(n.t==='box'||n.t==='form')dataNodesOf(n.c,out);if(n.t==='plugin'){dataNodesOf(n.ops,out);dataNodesOf(n.c,out)}}return out}
function kdEl(tag,cls,text){var e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined&&text!==null)e.textContent=text;return e}
function buildDataPanels(){DPANELS=[];var nodes=dataNodesOf(S,[]);nodes.forEach(function(n){
 var sec=kdEl('section','kelik-data kelik-data-panel');
 sec.setAttribute('data-kelik-table',n.table);sec.setAttribute('data-kelik-view',n.view);if(n.be)sec.setAttribute('data-kelik-backend',n.be);
 if(n.view==='call'){
  var cb=kdEl('button','kd-btn kd-primary',n.tail);cb.type='button';cb.setAttribute('data-kelik-call',n.act||'');
  if(n.prm)Object.keys(n.prm).forEach(function(k){cb.setAttribute('data-param-'+k,n.prm[k])});
  sec.appendChild(cb);var cst=kdEl('p','kd-status','');cst.setAttribute('role','status');sec.appendChild(cst);
  document.body.appendChild(sec);DPANELS.push(sec);return;
 }
 if(n.view==='pay'){
  var pa=kdEl('a','kd-btn kd-primary',n.tail);pa.setAttribute('data-kelik-pay','');pa.setAttribute('href',n.href||'#');
  if(n.pl)pa.setAttribute('data-kelik-pay-link',n.pl);
  if(n.pa)pa.setAttribute('data-kelik-pay-amount',n.pa);
  if(n.po)pa.setAttribute('data-kelik-pay-order',n.po);
  sec.appendChild(pa);var pst=kdEl('p','kd-status','');pst.setAttribute('role','status');pst.setAttribute('data-kelik-pay-status','');sec.appendChild(pst);
  document.body.appendChild(sec);DPANELS.push(sec);return;
 }
 if(n.view==='table'){sec.setAttribute('data-kelik-editable',n.ed?'true':'false');if(n.lv)sec.setAttribute('data-kelik-live','true');if(n.rc){sec.setAttribute('data-kelik-rowcall',n.rc);sec.setAttribute('data-kelik-rowcall-label',n.rcl||'')}if(n.fl)sec.setAttribute('data-kelik-filter',n.fl);if(n.jn)sec.setAttribute('data-kelik-join',n.jn);if(n.pg)sec.setAttribute('data-kelik-page',n.pg);if(n.sr)sec.setAttribute('data-kelik-search',n.sr);if(n.so)sec.setAttribute('data-kelik-sort',n.so)}else if(n.view==='stats'){sec.setAttribute('data-kelik-sum',n.sm||'');if((n.sk||[]).indexOf('count')>=0)sec.setAttribute('data-kelik-count','true');if((n.sk||[]).indexOf('recent')>=0)sec.setAttribute('data-kelik-recent','true')}else sec.setAttribute('data-kelik-submit',n.sub||'direct');
 sec.appendChild(kdEl('h2',null,n.title));
 sec.appendChild(kdEl('p','kd-note',n.note));
 if(n.view==='stats'){
  var stats=kdEl('div','kd-stats');
  (n.sk||[]).forEach(function(key,i){var card=kdEl('div','kd-stat');card.appendChild(kdEl('span','kd-stat-label',n.labels[i]||key));var val=kdEl('strong','kd-stat-value','');val.setAttribute('data-kelik-stat-value',key);card.appendChild(val);stats.appendChild(card)});
  sec.appendChild(stats);
 }else if(n.view==='table'){
  var mount=kdEl('div','kd-mount');var tbl=kdEl('table','kd-table');var thead=kdEl('thead');var tr=kdEl('tr');
  n.labels.forEach(function(l){tr.appendChild(kdEl('th',null,l))});
  thead.appendChild(tr);tbl.appendChild(thead);tbl.appendChild(kdEl('tbody'));mount.appendChild(tbl);sec.appendChild(mount);
 }else{
  var form=kdEl('form','kd-form');
  n.fields.forEach(function(f,i){
   var wrap=kdEl('div','kd-field');wrap.appendChild(kdEl('label',null,n.labels[i]));
   var inp;
   if(f.rl){inp=kdEl('select');inp.setAttribute('data-kelik-relation',f.rl);var o0=kdEl('option',null,'Choose\u2026');o0.value='';inp.appendChild(o0)}
   else{inp=kdEl('input');inp.type=f.ty==='EMAIL'?'email':f.ty==='TEL'?'tel':f.ty==='NUMBER'?'number':f.ty==='DATE'?'date':f.ty==='PASSWORD'?'password':(f.ty==='URL'||f.ty==='IMAGE')?'url':'text'}
   inp.name=f.n;inp.setAttribute('data-field',f.n);if(f.rq)inp.required=true;
   wrap.appendChild(inp);form.appendChild(wrap);
  });
  var btn=kdEl('button','kd-btn kd-primary',n.tail);btn.type='submit';form.appendChild(btn);sec.appendChild(form);
 }
 var st=kdEl('p','kd-status',(n.view==='table'||n.view==='stats')?n.tail:'');st.setAttribute('role','status');sec.appendChild(st);
 document.body.appendChild(sec);DPANELS.push(sec);
})}
function syncDataPanels(){if(!DPANELS)buildDataPanels();var rects=[];for(var i=0;i<items.length;i++)if(items[i].k==='data')rects.push(items[i]);for(var j=0;j<DPANELS.length;j++){var p=DPANELS[j],r=rects[j];if(!r){p.style.display='none';continue}p.style.display='';p.style.left=r.x+'px';p.style.top=r.y+'px';p.style.width=r.w+'px';p.style.height=r.h+'px'}}
`:""}${t.code?`function lumOf(c){var m=/^#([0-9a-fA-F]{6})$/.exec(c||'');if(!m)return 1;var v=parseInt(m[1],16);return (0.299*(v>>16&255)+0.587*(v>>8&255)+0.114*(v&255))/255}
function drawCodeLine(ln,x,y){var dark=lumOf(T.codeBg)<0.45;var kc=dark?'#ff7b72':'#cf222e',sc=dark?'#a5d6ff':'#0a3069',cc=dark?'#8b949e':'#6e7781',nc=dark?'#79c0ff':'#0550ae';var KW={PAGE:1,HEAD:1,STYLE:1,BODY:1,SCRIPT:1,H1:1,H2:1,H3:1,P:1,TEXT:1,ITEM:1,CODE:1,CELL:1,HEADER:1,NAV:1,MAIN:1,SECTION:1,FOOTER:1,DIV:1,LIST:1,TABLE:1,SIDEBAR:1,ROW:1,COLUMNS:1,CAROUSEL:1,CALLBAR:1,IMAGE:1,LINK:1,BUTTON:1,INPUT:1,VIDEO:1,FORM:1,SLIDE:1,END:1,ACCENT:1,TITLE:1,HIGHLIGHT:1,TRUE:1,FALSE:1};function seg(t,c){if(!t)return;cx.fillStyle=c;cx.fillText(t,x,y);x+=cx.measureText(t).width}var i=0;while(i<ln.length){var ch=ln[i];if(ch==='/'&&ln[i+1]==='/'){seg(ln.slice(i),cc);break}if(ch==='"'){var j=i+1;while(j<ln.length){if(ln.charCodeAt(j)===92){j+=2;continue}if(ln[j]==='"'){j++;break}j++}seg(ln.slice(i,j),sc);i=j;continue}if(ch>='A'&&ch<='Z'){var k=i+1;while(k<ln.length&&((ln[k]>='A'&&ln[k]<='Z')||(ln[k]>='0'&&ln[k]<='9')))k++;var w=ln.slice(i,k);seg(w,KW[w]?kc:T.codeFg);i=k;continue}if(ch>='0'&&ch<='9'){var d=i+1;while(d<ln.length&&((ln[d]>='0'&&ln[d]<='9')||ln[d]==='.'))d++;seg(ln.slice(i,d),nc);i=d;continue}var p=i+1;while(p<ln.length){var pc=ln[p];if(pc==='"'||(pc>='A'&&pc<='Z')||(pc>='0'&&pc<='9')||(pc==='/'&&ln[p+1]==='/'))break;p++}seg(ln.slice(i,p),T.codeFg);i=p}}
`:""}function itBounds(it){var ls=it.lines;if(ls&&ls.length&&(it.k==='tx'||it.k==='txr'))return[ls[0].y-4,ls[ls.length-1].y+28];var y0=it.y||0;return[y0,y0+(it.h||2)]}
function stkParse(stk){var m=/^([0-9.]+)px\\s+(.+)$/.exec(stk||'');return m?{w:parseFloat(m[1]),c:m[2]}:{w:1,c:'#000000'}}
function stateOf(it){if(ACTSET[it._i]&&(it.act2||it.act))return it.act2||it.act;if(HOVSET[it._i]&&it.hov)return it.hov;if(it.foc&&focusIdx>=0&&hits[focusIdx]&&hits[focusIdx].n===it.n)return it.foc;return null}
${t.fx?`var FXNOW=0,FXON=0,FXLOOP=0,FXEMA=16,FXSCALE=1,FXLAST=0,FXSLOW=0;
function fxRand(seed,i,salt){var v=Math.sin(seed*127.1+i*311.7+salt*74.7)*43758.5453;return v-Math.floor(v)}
function fxRgba(hex,a){var m=/^#([0-9a-fA-F]{3,8})$/.exec(hex||'');if(!m)return 'rgba(110,155,255,'+a+')';var h=m[1];if(h.length===3||h.length===4)h=h.split('').map(function(c){return c+c}).join('');return 'rgba('+parseInt(h.slice(0,2),16)+','+parseInt(h.slice(2,4),16)+','+parseInt(h.slice(4,6),16)+','+a+')'}
function drawFx(it){FXON=1;var fx=it.fx;cx.save();rr(it.x,it.y,it.w,it.h,it.r||0);cx.clip();var off=0;if(fx.px!==undefined&&!RM){off=Math.max(-it.h*0.12,Math.min(it.h*0.12,((it.y+it.h/2)-(SY+H/2))*fx.px*0.4))}
${t.fxG?"if(fx.g){var ang=(fx.g.ang||135)*Math.PI/180;var dx=Math.sin(ang),dy=-Math.cos(ang);var L=Math.hypot(it.w,it.h)/2;var cxm=it.x+it.w/2,cym=it.y+it.h/2+off;var gr=cx.createLinearGradient(cxm-dx*L,cym-dy*L,cxm+dx*L,cym+dy*L);var ph=RM?0.5:0.5+0.18*Math.sin(FXNOW/2800);gr.addColorStop(0,fx.g.a);gr.addColorStop(ph,fx.g.b);gr.addColorStop(1,fx.g.a);cx.fillStyle=gr;cx.fillRect(it.x,it.y,it.w,it.h)}":""}
${t.fxP?"if(fx.p&&!RM){var total=fx.p.n;var scale=Math.max(0.35,Math.min(1,it.w/900))*FXSCALE;var active=Math.max(6,Math.round(total*scale));var t=FXNOW/1000;cx.fillStyle=fxRgba(fx.p.c,0.55);var pts=[];for(var i=0;i<active;i++){var bx=fxRand(it.seed,i,1),by=fxRand(it.seed,i,2);var va=fxRand(it.seed,i,3)*6.2832;var vs=(0.25+fxRand(it.seed,i,4)*0.75)*fx.p.s;var px2=(bx+Math.cos(va)*vs*42*t/Math.max(1,it.w))%1;if(px2<0)px2+=1;var py2=(by+Math.sin(va)*vs*42*t/Math.max(1,it.h))%1;if(py2<0)py2+=1;var X=it.x+px2*it.w,Y=it.y+py2*it.h+off*0.5;pts.push([X,Y]);cx.beginPath();cx.arc(X,Y,1.1+fxRand(it.seed,i,5)*1.4,0,6.2832);cx.fill()}if(fx.p.l){cx.strokeStyle=fxRgba(fx.p.c,0.16);cx.lineWidth=1;for(var a=0;a<pts.length;a++){for(var b=a+1;b<pts.length;b++){var ddx=pts[a][0]-pts[b][0],ddy=pts[a][1]-pts[b][1];if(ddx*ddx+ddy*ddy<12100){cx.beginPath();cx.moveTo(pts[a][0],pts[a][1]);cx.lineTo(pts[b][0],pts[b][1]);cx.stroke()}}}}}":""}
cx.restore()}
`:""}function drawSet(stk){var drawn=0,vT=SY-240,vB=SY+H+240;var CLIPS={};for(var ci3=0;ci3<items.length;ci3++){var cit2=items[ci3];if(cit2.ovf&&cit2.rng){for(var cj3=cit2.rng[0]+1;cj3<=cit2.rng[1];cj3++)CLIPS[cj3]={x:cit2.x,y:cit2.y,w:cit2.w,h:cit2.h,r:cit2.r||0,r4:cit2.r4||null}}}var LIFTS={};for(var li=0;li<items.length;li++){var lit=items[li];var lp=ACTSET[li]?(lit.act||lit.act2):(HOVSET[li]?lit.hov:null);var lift=lp&&lp.lift?lp.lift:0;if(lift){if(lit.rng){for(var lj=lit.rng[0];lj<=lit.rng[1];lj++)LIFTS[lj]=-lift}else LIFTS[li]=-lift}}for(var i=0;i<items.length;i++){var it=items[i];it._i=i;var dy=LIFTS[i]||0;if(dy){it=Object.assign({},it);it.y=(it.y||0)+dy;if(it.lines){it.lines=it.lines.map(function(L){var c2=Object.assign({},L);c2.y=L.y+dy;return c2})}}if((it.st||0)!==stk)continue;var clipR=CLIPS[i];if(clipR){cx.save();if(clipR.r4)rr4(clipR.x,clipR.y,clipR.w,clipR.h,clipR.r4);else rr(clipR.x,clipR.y,clipR.w,clipR.h,clipR.r);cx.clip()}if(stk===0${t.carousel?"&&it.k!=='clip'&&it.k!=='unclip'":""}){var bb=itBounds(it);if(bb[1]<vT||bb[0]>vB){if(clipR)cx.restore();continue}}drawn++;${t.reveal?"var rvOn=0;if(it.rv&&stk===0){var rp=IXRM?1:Math.max(0,Math.min(1,(SY+H-((it.rvY||0)+(it.rvO||0)))/Math.max(120,H*0.3)));if(rp<1){cx.save();rvOn=1;if(it.rv==='fade')cx.globalAlpha=rp;else if(it.rv==='slide'){cx.globalAlpha=rp;cx.translate(0,(1-rp)*24)}else{var rb=itBounds(it);var rcx=(it.x||0)+(it.w||0)/2,rcy=(rb[0]+rb[1])/2;cx.globalAlpha=rp;cx.translate(rcx,rcy);var rs=0.92+0.08*rp;cx.scale(rs,rs);cx.translate(-rcx,-rcy)}}}":""}var pscOn=0;var psc=(it.k==='pill'||it.k==='btn')?pressScale(it):1;if(psc!==1){cx.save();pscOn=1;var pcx=it.x+it.w/2,pcy=it.y+it.h/2;cx.translate(pcx,pcy);cx.scale(psc,psc);cx.translate(-pcx,-pcy);cx.globalAlpha*=0.92}
${t.carousel?`  if(it.k==='clip'){cx.save();cx.beginPath();cx.rect(it.x,it.y,it.w,it.h);cx.clip()}
  else if(it.k==='unclip'){cx.restore()}
  else `:"  "}if(it.k==='tx'){cx.font=it.font;cx.letterSpacing=(it.ls||0)+'px';if(it.stk){var sp=stkParse(it.stk);cx.lineWidth=sp.w;cx.strokeStyle=sp.c;for(var j=0;j<it.lines.length;j++)cx.strokeText(it.lines[j].s,it.lines[j].x,it.lines[j].y)}else{cx.fillStyle=it.color;for(var j=0;j<it.lines.length;j++)cx.fillText(it.lines[j].s,it.lines[j].x,it.lines[j].y)}}
${t.accent?`  else if(it.k==='txr'){cx.letterSpacing=(it.ls||0)+'px';for(var j2=0;j2<it.lines.length;j2++){var runs=it.lines[j2].runs;for(var r2=0;r2<runs.length;r2++){cx.font=font(it.fs||T.base,runs[r2].b!==undefined?runs[r2].b:0,it.fam,it.it);if(it.stk){var sp2=stkParse(it.stk);cx.lineWidth=sp2.w;cx.strokeStyle=sp2.c;cx.strokeText(runs[r2].s,runs[r2].x,it.lines[j2].y)}else{cx.fillStyle=gradText(runs[r2].c,runs[r2].x,runs[r2].w);cx.fillText(runs[r2].s,runs[r2].x,it.lines[j2].y)}}}}
`:""}
  else if(it.k==='bar'){cx.fillStyle=T.link;cx.fillRect(it.x,it.y,it.w,it.h)}
  else if(it.k==='check'){cx.beginPath();cx.arc(it.x+13,it.y+13,13,0,6.3);cx.fillStyle='rgba(31,170,85,0.2)';cx.fill();cx.lineWidth=1;cx.strokeStyle='rgba(31,170,85,0.5)';cx.stroke();var cs=14/24,cox=it.x+6,coy=it.y+6;cx.strokeStyle='#8ff0b3';cx.lineWidth=3*cs;cx.lineCap='round';cx.lineJoin='round';cx.beginPath();cx.moveTo(cox+20*cs,coy+6*cs);cx.lineTo(cox+9*cs,coy+17*cs);cx.lineTo(cox+4*cs,coy+12*cs);cx.stroke()}
${t.menu?`  else if(it.k==='burger'){rr(it.x,it.y,it.w,it.h,12);cx.fillStyle='rgba(255,255,255,0.07)';cx.fill();cx.lineWidth=1;cx.strokeStyle='rgba(255,255,255,0.14)';cx.stroke();cx.fillStyle=it.fg;if(it.open){cx.strokeStyle=it.fg;cx.lineWidth=2;cx.lineCap='round';cx.beginPath();cx.moveTo(it.x+16,it.y+16);cx.lineTo(it.x+32,it.y+32);cx.moveTo(it.x+32,it.y+16);cx.lineTo(it.x+16,it.y+32);cx.stroke()}else{for(var bb=0;bb<3;bb++){rr(it.x+13,it.y+16+bb*7,22,2,1);cx.fill()}}}
`:""}${t.chips||t.nav?`  else if(it.k==='chip'){rr(it.x,it.y,it.w,it.h,999);if(it.bg){bgFill(it.bg,it.x,it.y,it.w,it.h);cx.fill()}else if(it.act){cx.fillStyle=T.btnBg;cx.fill()}else{cx.fillStyle='rgba(127,127,127,0.14)';cx.fill()}cx.font=it.font;cx.letterSpacing='0px';cx.fillStyle=it.bg?'#ffffff':it.act?'#ffffff':it.fg;var ctw2=cx.measureText(it.txt).width;cx.fillText(it.txt,it.x+(it.w-ctw2)/2,it.y+(it.h-T.base+1)/2)}
`:""}${t.sidebar?`  else if(it.k==='sbbar'){cx.font=font(T.base,1);cx.letterSpacing='0px';cx.fillStyle=T.sbFg;cx.fillText(it.txt,it.x+20,it.y+14);cx.strokeStyle=T.sbFg;cx.lineWidth=2.2;cx.lineCap='round';cx.beginPath();if(it.open){cx.moveTo(it.x+it.w-34,it.y+28);cx.lineTo(it.x+it.w-26,it.y+20);cx.lineTo(it.x+it.w-18,it.y+28)}else{cx.moveTo(it.x+it.w-34,it.y+20);cx.lineTo(it.x+it.w-26,it.y+28);cx.lineTo(it.x+it.w-18,it.y+20)}cx.stroke()}
`:""}${t.callbar?`  else if(it.k==='cbar'){cx.fillStyle='rgba(5,15,38,0.96)';cx.fillRect(it.x,it.y,it.w,it.h);cx.fillStyle='rgba(255,255,255,0.14)';cx.fillRect(it.x,it.y,it.w,1)}
`:""}
  else if(it.k==='div'){cx.globalAlpha=0.25;cx.fillStyle=T.link;cx.fillRect(it.x,it.y,it.w,1);cx.globalAlpha=1}
${t.tabs?`  else if(it.k==='tab'){rr(it.x,it.y,it.w,it.h,8);if(it.on){bgFill(T.btnBg,it.x,it.y,it.w,it.h);cx.fill()}else{cx.fillStyle='rgba(127,127,127,0.14)';cx.fill()}cx.font=it.font;cx.letterSpacing='0px';cx.fillStyle=it.on?T.btnFg:(FG||T.fg);var ttw3=cx.measureText(it.txt).width;cx.fillText(it.txt,it.x+(it.w-ttw3)/2,it.y+(it.h-T.base*1.117)/2);if(it.on){cx.fillStyle=T.btnFg;cx.fillRect(it.x+10,it.y+it.h-4,it.w-20,2)}}
`:""}${t.acc?`  else if(it.k==='acch'){rr(it.x,it.y,it.w,it.h,8);cx.fillStyle='rgba(127,127,127,0.12)';cx.fill();cx.lineWidth=1;cx.strokeStyle='rgba(127,127,127,0.35)';cx.stroke();cx.font=it.font;cx.letterSpacing='0px';cx.fillStyle=FG||T.fg;cx.fillText(it.txt,it.x+16,it.y+(it.h-T.base*1.117)/2);cx.font=font(T.base+6,1);var gly=it.open?'\\u2212':'+';var gw3=cx.measureText(gly).width;cx.fillText(gly,it.x+it.w-16-gw3,it.y+(it.h-(T.base+6)*1.117)/2)}
`:""}${t.dyn?`  else if(it.k==='hours'){rr(it.x,it.y,it.w,it.h,999);cx.fillStyle=it.open?'rgba(19,115,51,0.14)':'rgba(179,38,30,0.12)';cx.fill();cx.lineWidth=1;cx.strokeStyle=it.open?'rgba(19,115,51,0.5)':'rgba(179,38,30,0.45)';cx.stroke();cx.beginPath();cx.arc(it.x+18,it.y+it.h/2,5,0,6.3);cx.fillStyle=it.open?'#137333':'#b3261e';cx.fill();cx.font=it.font;cx.letterSpacing='0px';cx.fillStyle=FG||T.fg;cx.fillText(it.txt,it.x+30,it.y+(it.h-T.base*1.117)/2)}
`:""}${t.modal?`  else if(it.k==='mdim'){cx.fillStyle='rgba(0,0,0,0.55)';cx.fillRect(it.x,it.y,it.w,it.h)}
  else if(it.k==='mcard'){rr(it.x,it.y,it.w,it.h,16);cx.fillStyle=T.bg.indexOf('gradient(')<0?T.bg:'#ffffff';cx.fill();cx.lineWidth=1;cx.strokeStyle='rgba(127,127,127,0.4)';cx.stroke()}
`:""}
${t.fx?`  else if(it.k==='fxband'){drawFx(it)}
`:""}${t.sidebar||t.headerBand||t.sectionBand?`  else if(it.k==='band'){fillBand(it,stateOf(it))}
`:""}${t.bgimg?`  else if(it.k==='bgimg'){bgFill(it.bg,it.x,it.y,it.w,it.h);cx.fillRect(it.x,it.y,it.w,it.h);var bim=imgFor(pickSrc(it.vars,it.src,it.w*DPR));if(bim.naturalWidth){var bpx=it.bgpx!==undefined?it.bgpx:0.5,bpy=it.bgpy!==undefined?it.bgpy:0.5;${t.fxPx?"var fxp=it.px!==undefined&&!RM?Math.max(-it.h*0.12,Math.min(it.h*0.12,((it.y+it.h/2)-(SY+H/2))*it.px*0.4)):0;var fph=it.px!==undefined?it.h*1.24:it.h;if(it.px!==undefined){cx.save();cx.beginPath();cx.rect(it.x,it.y,it.w,it.h);cx.clip()}":""}if(it.bgsz==='contain'){var cs=Math.min(it.w/bim.naturalWidth,${t.fxPx?"fph":"it.h"}/bim.naturalHeight),cdw=bim.naturalWidth*cs,cdh=bim.naturalHeight*cs;cx.drawImage(bim,it.x+(it.w-cdw)*bpx,it.y+(${t.fxPx?"fph":"it.h"}-cdh)*bpy${t.fxPx?"-(fph-it.h)/2+fxp":""},cdw,cdh)}else{var bs=Math.max(it.w/bim.naturalWidth,${t.fxPx?"fph":"it.h"}/bim.naturalHeight),bsw=it.w/bs,bsh=${t.fxPx?"fph":"it.h"}/bs;cx.drawImage(bim,(bim.naturalWidth-bsw)*bpx,(bim.naturalHeight-bsh)*bpy,bsw,bsh,it.x,it.y${t.fxPx?"-(fph-it.h)/2+fxp":""},it.w,${t.fxPx?"fph":"it.h"})}${t.fxPx?"if(it.px!==undefined)cx.restore();":""}}if(it.ov){cx.fillStyle=it.ov;cx.fillRect(it.x,it.y,it.w,it.h)}}
`:""}${t.sidebar?`  else if(it.k==='sbbg'){cx.fillStyle=T.sbBg;cx.fillRect(it.x,it.y,it.w,it.h)}
  else if(it.k==='slink'){if(it.act){cx.fillStyle=T.btnBg;cx.fillRect(it.x,it.y,it.w,it.h)}cx.font=it.font;cx.letterSpacing='0px';cx.fillStyle=it.act?'#ffffff':T.sbFg;cx.fillText(it.txt,it.x+20,it.y+(it.h-T.base)/2)}
`:""}${t.code?`${t.code?"  else if(it.k==='code'){":""}rr(it.x,it.y,it.w,it.h,6);cx.fillStyle=T.codeBg;cx.fill();cx.lineWidth=1;cx.strokeStyle='#dddddd';cx.stroke();cx.fillStyle=T.link;cx.fillRect(it.x,it.y,5,it.h);cx.save();cx.beginPath();cx.rect(it.x,it.y,it.w,it.h);cx.clip();if(it.th){cx.fillStyle='rgba(127,127,127,0.14)';cx.fillRect(it.x,it.y,it.w,it.th);cx.fillStyle='rgba(127,127,127,0.35)';cx.fillRect(it.x,it.y+it.th-1,it.w,1);cx.beginPath();cx.arc(it.x+16,it.y+17,5,0,6.3);cx.fillStyle='#e8262f';cx.fill();cx.beginPath();cx.arc(it.x+32,it.y+17,5,0,6.3);cx.fillStyle='#f5a623';cx.fill();cx.beginPath();cx.arc(it.x+48,it.y+17,5,0,6.3);cx.fillStyle='#1faa55';cx.fill();cx.font=font(T.base-3,1);cx.letterSpacing='0px';cx.fillStyle=T.codeFg;cx.fillText(it.title,it.x+64,it.y+9)}cx.font=it.font;cx.letterSpacing='0px';for(var ci=0;ci<it.lines.length;ci++){var ly=it.y+14+(it.th||0)+ci*it.lh;if(it.hl){drawCodeLine(it.lines[ci],it.x+18,ly)}else{cx.fillStyle=T.codeFg;cx.fillText(it.lines[ci],it.x+18,ly)}}cx.restore()}
${t.code,""}
`:""}
${t.table?`  else if(it.k==='trow'){if(it.head){cx.fillStyle=T.btnBg;cx.fillRect(it.x,it.y,it.w,it.h)}else if(it.zebra){cx.globalAlpha=0.06;cx.fillStyle=T.fg;cx.fillRect(it.x,it.y,it.w,it.h);cx.globalAlpha=1}cx.font=it.font;cx.letterSpacing='0px';cx.fillStyle=it.head?'#ffffff':T.p.c;for(var tc=0;tc<it.cells.length;tc++){var cell=it.cells[tc];for(var tl=0;tl<cell.lines.length;tl++)cx.fillText(cell.lines[tl],cell.x+it.pad,it.y+10+tl*it.lh)}cx.globalAlpha=0.2;cx.fillStyle=T.fg;cx.fillRect(it.x,it.y+it.h-1,it.w,1);cx.globalAlpha=1}
`:""}
${t.headerBand?`  else if(it.k==='navact'){rr(it.x,it.y,it.w,it.h,10);if(T.navAct){cx.fillStyle=T.navAct;cx.fill()}else{cx.globalAlpha=0.18;cx.fillStyle=T.btnBg;cx.fill();cx.globalAlpha=1}}
`:""}  else if(it.k==='a'){cx.font=it.font;cx.letterSpacing=(it.ls||0)+'px';cx.fillStyle=it.color||T.link;cx.fillText(it.txt,it.x,it.y);if(!it.nav&&it.uline)cx.fillRect(it.x,it.y+it.h-2,it.w,1)}
${t.pill?`  else if(it.k==='pill'){var pst2=stateOf(it);var pbg=pst2&&pst2.bg?pst2.bg:it.bg,pbd=pst2&&pst2.bd?pst2.bd:it.bd,pfg=pst2&&pst2.fg?pst2.fg:it.fg,pshx=pst2&&pst2.shx?pst2.shx:it.shx;if(it.dis)cx.globalAlpha=0.5;var phs=pshx?applyShadow({shx:pshx}):0;var psp=phs?phs.sp||0:0;rr(it.x-psp,it.y-psp,it.w+2*psp,it.h+2*psp,it.r+psp);if(phs){cx.fillStyle=pbg.indexOf('gradient(')<0?pbg:'rgba(0,0,0,1)';cx.fill();clearShadow()}cx.save();rr(it.x,it.y,it.w,it.h,it.r);cx.clip();bgFill(pbg,it.x,it.y,it.w,it.h);cx.restore();if(pbd){var pb2=bdParse(pbd);rr(it.x,it.y,it.w,it.h,it.r);cx.lineWidth=pb2.w;cx.strokeStyle=pb2.c;(cx.setLineDash&&cx.setLineDash(pb2.dash||[]));cx.stroke();(cx.setLineDash&&cx.setLineDash([]))}cx.font=it.font;cx.letterSpacing='0px';cx.fillStyle=pfg;var ptw2=it.tw!==undefined?it.tw:cx.measureText(it.txt).width;var ptot=(it.icw||0)+(it.icw?(it.icg!==undefined?it.icg:12.4):0)+ptw2;var psx=it.x+(it.w-ptot)/2;if(it.icw&&it.ic&&it.ic.naturalWidth)cx.drawImage(it.ic,psx,it.y+(it.h-it.icw)/2,it.icw,it.icw);cx.fillText(it.txt,psx+(it.icw?it.icw+(it.icg!==undefined?it.icg:12.4):0),it.y+(it.h-(it.fs||T.base)*1.117)/2);cx.globalAlpha=1}
  else if(it.k==='btn'){var bst2=stateOf(it);var bbg=bst2&&bst2.bg?bst2.bg:it.bg,bbd2=bst2&&bst2.bd?bst2.bd:it.bd,bfg=bst2&&bst2.fg?bst2.fg:it.fg,bshx=bst2&&bst2.shx?bst2.shx:it.shx;var brad=it.rad>=0?it.rad:(it.pill?it.h/2:T.btnR);if(it.dis)cx.globalAlpha=0.5;var bhs=bshx?applyShadow({shx:bshx}):0;var bsp=bhs?bhs.sp||0:0;rr(it.x-bsp,it.y-bsp,it.w+2*bsp,it.h+2*bsp,brad+bsp);if(bhs){cx.fillStyle=(bbg||T.btnBg).indexOf('gradient(')<0?(bbg||T.btnBg):'rgba(0,0,0,1)';cx.fill();clearShadow()}if(it.out){cx.lineWidth=2;cx.strokeStyle=bbg||T.btnBg;cx.stroke()}else{cx.save();rr(it.x,it.y,it.w,it.h,brad);cx.clip();bgFill(bbg||(it.dark?T.btnDark:T.btnBg),it.x,it.y,it.w,it.h);cx.restore()}if(bbd2){var bb3=bdParse(bbd2);rr(it.x,it.y,it.w,it.h,brad);cx.lineWidth=bb3.w;cx.strokeStyle=bb3.c;(cx.setLineDash&&cx.setLineDash(bb3.dash||[]));cx.stroke();(cx.setLineDash&&cx.setLineDash([]))}cx.font=it.font;cx.letterSpacing='0px';cx.fillStyle=bfg||(it.out?(bbg||T.btnBg):T.btnFg);var btw=it.tw!==undefined?it.tw:cx.measureText(it.txt).width;var btot=(it.icw||0)+(it.icw?(it.icg!==undefined?it.icg:12.4):0)+btw;var bsx=it.x+(it.w-btot)/2;if(it.icw&&it.ic&&it.ic.naturalWidth)cx.drawImage(it.ic,bsx,it.y+(it.h-it.icw)/2,it.icw,it.icw);cx.fillText(it.txt,bsx+(it.icw?it.icw+(it.icg!==undefined?it.icg:12.4):0),it.y+(it.h-(it.fs||T.base)*1.117)/2);cx.globalAlpha=1}
`:`  else if(it.k==='btn'){rr(it.x,it.y,it.w,it.h,T.btnR);cx.fillStyle=it.dark?T.btnDark:T.btnBg;cx.fill();cx.font=it.font;cx.letterSpacing='0px';cx.fillStyle=T.btnFg;var tw=cx.measureText(it.txt).width;cx.fillText(it.txt,it.x+(it.w-tw)/2,it.y+(it.h-T.base)/2)}
`}
${t.imgx?`  else if(it.k==='img'){var ist2=stateOf(it);var ibd3=ist2&&ist2.bd?ist2.bd:it.bd,ishx2=ist2&&ist2.shx?ist2.shx:it.shx;function rrTop(x,y,w,h,r){r=Math.min(r,w/2);cx.beginPath();cx.moveTo(x,y+h);cx.lineTo(x,y+r);cx.arcTo(x,y,x+r,y,r);cx.lineTo(x+w-r,y);cx.arcTo(x+w,y,x+w,y+r,r);cx.lineTo(x+w,y+h);cx.closePath()}if(ishx2){var ish3=shParse(ishx2);if(ish3){cx.shadowColor=ish3.c;cx.shadowBlur=ish3.b;cx.shadowOffsetX=ish3.x;cx.shadowOffsetY=ish3.y;var isp=ish3.sp||0;if(it.r4)rr4(it.x-isp,it.y-isp,it.w+2*isp,it.h+2*isp,it.r4.map(function(v){return v+isp}));else rr(it.x-isp,it.y-isp,it.w+2*isp,it.h+2*isp,(it.r||0)+isp);cx.fillStyle='rgba(0,0,0,1)';cx.fill();clearShadow()}}cx.save();if(it.r4)rr4(it.x,it.y,it.w,it.h,it.r4);else if(it.r)rr(it.x,it.y,it.w,it.h,it.r);if(it.r||it.r4)cx.clip();if(it.im.naturalWidth){var ikey=(it.im.src||'')+'|'+Math.round(it.w)+'x'+Math.round(it.h)+'|'+(it.posx!==undefined?it.posx:0.5)+','+(it.posy!==undefined?it.posy:0.5)+'|'+DPR+'|'+(it.fit?1:0);var isp2=IMGS3[ikey];if(!isp2&&document.createElement){var oc2=document.createElement('canvas');oc2.width=Math.max(1,Math.round(it.w*DPR));oc2.height=Math.max(1,Math.round(it.h*DPR));var ox2=oc2.getContext('2d');var nw=it.im.naturalWidth,nh=it.im.naturalHeight;if(it.fit){var sc=Math.max(it.w/nw,it.h/nh),sw3=it.w/sc,sh3=it.h/sc,sx3=(nw-sw3)*(it.posx!==undefined?it.posx:0.5),sy3=(nh-sh3)*(it.posy!==undefined?it.posy:0.5);ox2.drawImage(it.im,sx3,sy3,sw3,sh3,0,0,oc2.width,oc2.height)}else{ox2.drawImage(it.im,0,0,oc2.width,oc2.height)}isp2=oc2;IMGS3[ikey]=isp2}if(isp2)cx.drawImage(isp2,it.x,it.y,it.w,it.h);else cx.drawImage(it.im,it.x,it.y,it.w,it.h)}else{cx.fillStyle='#dddddd';cx.fillRect(it.x,it.y,it.w,it.h);cx.font=font(T.base-2,0);cx.letterSpacing='0px';cx.fillStyle='#555555';cx.fillText(it.alt,it.x+8,it.y+8)}cx.restore();if(ibd3){var ib2=bdParse(ibd3);if(it.r4)rr4(it.x,it.y,it.w,it.h,it.r4);else rr(it.x,it.y,it.w,it.h,it.r||0);cx.lineWidth=ib2.w;cx.strokeStyle=ib2.c;(cx.setLineDash&&cx.setLineDash(ib2.dash||[]));cx.stroke();(cx.setLineDash&&cx.setLineDash([]))}}
`:`  else if(it.k==='img'){if(it.im.naturalWidth){cx.drawImage(it.im,it.x,it.y,it.w,it.h)}else{cx.fillStyle='#dddddd';cx.fillRect(it.x,it.y,it.w,it.h);cx.font=font(T.base-2,0);cx.letterSpacing='0px';cx.fillStyle='#555555';cx.fillText(it.alt,it.x+8,it.y+8)}}
`}
${t.carousel?`  else if(it.k==='ccard'){fillBand(it,stateOf(it))}
  else if(it.k==='cbtn'){if(it.dis)cx.globalAlpha=0.3;cx.beginPath();cx.arc(it.x+24,it.y+24,24,0,6.3);cx.fillStyle=it.bg||'rgba(127,127,127,0.15)';cx.fill();var cbd=it.bd?bdParse(it.bd):{w:1,c:'rgba(127,127,127,0.4)',dash:null};cx.lineWidth=cbd.w;cx.strokeStyle=cbd.c;(cx.setLineDash&&cx.setLineDash(cbd.dash||[]));cx.stroke();(cx.setLineDash&&cx.setLineDash([]));cx.font=font(21,0);cx.letterSpacing='0px';cx.fillStyle=T.fg;var ctw=cx.measureText(it.txt).width;cx.fillText(it.txt,it.x+(48-ctw)/2,it.y+(48-21*1.117)/2);cx.globalAlpha=1}
  else if(it.k==='cdot'){cx.beginPath();cx.arc(it.x+6,it.y+6,it.on?7.5:6,0,6.3);cx.fillStyle=it.on?(it.da||T.btnBg):(it.dc||'rgba(127,127,127,0.4)');cx.fill()}
  else if(it.k==='tag'){rr(it.x,it.y,it.w,it.h,999);cx.fillStyle=it.bg;cx.fill();var tbd=bdParse(it.bd);cx.lineWidth=tbd.w;cx.strokeStyle=tbd.c;cx.stroke();cx.font=font(12,800);cx.letterSpacing='0px';cx.fillStyle=it.fg;var ttw2=cx.measureText(it.txt).width;cx.fillText(it.txt,it.x+(it.w-ttw2)/2,it.y+(it.h-12*1.117)/2)}
`:""}
  ${t.vid?`  else if(it.k==='vid'){var v=vidFor(it.n.src);cx.fillStyle='#000000';cx.fillRect(it.x,it.y,it.w,it.h);if(v.readyState>=2){cx.drawImage(v,it.x,it.y,it.w,it.h)}
if(v.paused){cx.fillStyle='#ffffff';cx.beginPath();var px=it.x+it.w/2,py=it.y+it.h/2;cx.moveTo(px-14,py-18);cx.lineTo(px+18,py);cx.lineTo(px-14,py+18);cx.closePath();cx.fill();cx.font=font(T.base-2,0);cx.letterSpacing='0px';cx.fillText('Video',it.x+8,it.y+8)}}
`:""}
  else if(it.k==='in'){var foc=focusIdx>=0&&hits[focusIdx]&&hits[focusIdx].n===it.n;var nn=it.n;if(nn.dis)cx.globalAlpha=0.6;var fs3=nn.sz||T.base;var pad3=nn.pad||[0,10,0,10];var rad3=nn.rad!==undefined?nn.rad:6;var newStyle=!!(nn.pad||nn.sz||nn.hgt);var bgc=(foc&&nn.foc&&nn.foc.bg)?nn.foc.bg:(nn.bg||T.bg);rr(it.x,it.y,it.w,it.h,rad3);cx.fillStyle=bgc;cx.fill();if((FVMOD||nn.focA)&&foc&&nn.bd){rr(it.x-2,it.y-2,it.w+4,it.h+4,rad3+2);cx.lineWidth=3;cx.strokeStyle=nn.focC||'rgba(43,127,255,0.55)';cx.stroke()}var bdp=nn.bd?bdParse(nn.bd):{w:1,c:'#999999'};cx.lineWidth=nn.bd?bdp.w:(foc?2:1);cx.strokeStyle=nn.inv?'#d93025':(foc?(nn.foc&&nn.foc.bd?bdParse(nn.foc.bd).c:(nn.focC||(nn.bd?'#0b4fc0':'#1a73e8'))):bdp.c);rr(it.x,it.y,it.w,it.h,rad3);cx.stroke();cx.font=font(fs3,0);cx.letterSpacing='0px';var txp=newStyle?it.x+bdp.w+pad3[3]:it.x+10,typ=newStyle?it.y+bdp.w+pad3[0]+(fs3*1.6-fs3*1.117)/2:it.y+11;cx.save();cx.beginPath();cx.rect(it.x+2,it.y+2,it.w-4,it.h-4);cx.clip();if(nn.type==='SELECT'){var sval=nn.v||'';cx.fillStyle=sval?T.fg:T.p.c;cx.fillText(sval||nn.ph||'',txp,typ);cx.strokeStyle=T.p.c;cx.lineWidth=2;cx.lineCap='round';cx.beginPath();var chx=it.x+it.w-22,chy=it.y+it.h/2;cx.moveTo(chx-6,chy-3);cx.lineTo(chx,chy+3);cx.lineTo(chx+6,chy-3);cx.stroke()}else if(nn.type==='TEXTAREA'){var tval=nn.v||'';var tw3=it.w-bdp.w*2-pad3[1]-pad3[3];if(tval){cx.fillStyle=T.fg;var tlines=wrap(tval,font(fs3,0),tw3,0);for(var ti=0;ti<tlines.length;ti++)cx.fillText(tlines[ti],txp,typ+ti*fs3*1.6);if(foc&&caretOn){cx.fillStyle=T.fg;var lastW=cx.measureText(tlines[tlines.length-1]||'').width;cx.fillRect(txp+lastW+1,typ+(tlines.length-1)*fs3*1.6,1,fs3*1.25)}}else if(nn.ph){cx.fillStyle=T.p.c;var plines=wrap(nn.ph,font(fs3,0),tw3,0);for(var pi2=0;pi2<plines.length;pi2++)cx.fillText(plines[pi2],txp,typ+pi2*fs3*1.6);if(foc&&caretOn){cx.fillStyle=T.fg;cx.fillRect(txp,typ,1,fs3*1.25)}}}else{var val=nn.type==='PASSWORD'?String(nn.v||'').replace(/./g,'\\u2022'):(nn.v||'');if(val){cx.fillStyle=T.fg;cx.fillText(val,txp,typ)}else if(nn.ph){cx.fillStyle=T.p.c;cx.fillText(nn.ph,txp,typ)}if(foc&&caretOn){cx.fillStyle=T.fg;var cw2=cx.measureText(val).width;cx.fillRect(txp+cw2+1,newStyle?typ-2:it.y+10,1,newStyle?fs3*1.25:20)}}cx.restore();cx.globalAlpha=1}
 ${t.reveal?"if(rvOn)cx.restore();":""}if(pscOn)cx.restore();if(clipR)cx.restore()}if(stk===0&&SELN&&SELN.opts){for(var di3=0;di3<items.length;di3++){var dit=items[di3];if(dit.k==='in'&&dit.n===SELN){var dfs=SELN.sz||T.base,dpad=SELN.pad||[0,10,0,10],drad=SELN.rad!==undefined?SELN.rad:6;var dy0=dit.y+dit.h+4,dh=SELN.opts.length*40;rr(dit.x,dy0,dit.w,dh,drad);cx.fillStyle=SELN.bg||T.bg;cx.fill();var dbd=SELN.bd?bdParse(SELN.bd):{w:1,c:'#999999'};cx.lineWidth=dbd.w;cx.strokeStyle=dbd.c;cx.stroke();cx.font=font(dfs,0);cx.letterSpacing='0px';for(var oi2=0;oi2<SELN.opts.length;oi2++){var oy2=dy0+oi2*40;if(PY+SY>=oy2&&PY+SY<oy2+40&&PX>=dit.x&&PX<=dit.x+dit.w){cx.fillStyle='rgba(43,127,255,0.18)';cx.fillRect(dit.x+1,oy2,dit.w-2,40)}cx.fillStyle=T.fg;cx.fillText(SELN.opts[oi2],dit.x+dbd.w+dpad[3],oy2+(40-dfs*1.117)/2)}break}}}if(stk===0)STATS.mainItems=drawn;else STATS.overlayItems=drawn}
function drawFocus(h){var fc=h.n&&h.n.focC?h.n.focC:null;cx.lineWidth=2;cx.strokeStyle='#111111';cx.strokeRect(h.x-6,h.y-6,h.w+12,h.h+12);cx.lineWidth=3;cx.strokeStyle='#ffffff';cx.strokeRect(h.x-4,h.y-4,h.w+8,h.h+8);cx.lineWidth=2;cx.strokeStyle=fc||'#0b57d0';cx.strokeRect(h.x-2,h.y-2,h.w+4,h.h+4)}
function drawMain(){STATS.draws++;${t.fx?"FXNOW=performance.now();FXON=0;":""}SY=window.scrollY||0;cx.setTransform(1,0,0,1,0,0);bgFill(T.bg,0,0,cv.width,cv.height);cx.fillRect(0,0,cv.width,cv.height);cx.textBaseline='top';
 cx.setTransform(DPR,0,0,DPR,0,-SY*DPR);var ep=RM?1:Math.min(1,(performance.now()-ENTER0)/250);if(ep<1){cx.globalAlpha=ep;cx.translate(0,(1-ep)*10)}drawSet(0);cx.globalAlpha=1;
 if((FVMOD||(hits[focusIdx]&&hits[focusIdx].n&&hits[focusIdx].n.focA))&&focusIdx>=0&&hits[focusIdx]&&!hits[focusIdx].st){cx.setTransform(DPR,0,0,DPR,0,-SY*DPR);drawFocus(hits[focusIdx])}${e?"cx.setTransform(DPR,0,0,DPR,0,-SY*DPR);drawEditFocus();":""}${t.fx?"if(FXON&&!RM&&!FXLOOP){FXLOOP=1;requestAnimationFrame(animTick)}":""}}
${t.sticky||t.callbar||t.modal?`function drawOverlay(){if(!zoc)return;zoc.setTransform(1,0,0,1,0,0);zoc.clearRect(0,0,zo.width,zo.height);zoc.textBaseline='top';var sv=cx;cx=zoc;
 if(HDRH>0){cx.setTransform(1,0,0,1,0,0);if(T.hdrBlur){try{blurDraw(0,0,zo.width,HDRH*DPR,0,0,zo.width,HDRH*DPR,T.hdrBlur*DPR)}catch(_){bgFill(T.bg,0,0,zo.width,HDRH*DPR);cx.fillRect(0,0,zo.width,HDRH*DPR)}}else{bgFill(T.bg,0,0,zo.width,HDRH*DPR);cx.fillRect(0,0,zo.width,HDRH*DPR)}}
 cx.setTransform(DPR,0,0,DPR,0,0);drawSet(1);
${t.callbar?` cx.setTransform(1,0,0,1,0,0);bgFill(T.bg,0,(H-73)*DPR,zo.width,73*DPR);cx.fillRect(0,(H-73)*DPR,zo.width,73*DPR);cx.setTransform(DPR,0,0,DPR,0,0);drawSet(2);
`:""}${t.modal?` cx.setTransform(DPR,0,0,DPR,0,0);drawSet(3);
`:""} if((FVMOD||(hits[focusIdx]&&hits[focusIdx].n&&hits[focusIdx].n.focA))&&focusIdx>=0&&hits[focusIdx]&&hits[focusIdx].st){cx.setTransform(DPR,0,0,DPR,0,0);drawFocus(hits[focusIdx])}cx=sv}`:"function drawOverlay(){}"}
function draw(){drawMain();drawOverlay()}
function scheduleDraw(){if(rafP)return;rafP=1;requestAnimationFrame(function(){rafP=0;STATS.scrollDraws++;drawMain();clearTimeout(OVT);OVT=setTimeout(drawOverlay,120)})}
// Smoothness: carousel 450ms ease-out, page-enter 250ms, press 120ms; instant under reduced motion.
var RM=!!(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches);
var ENTER0=performance.now(),CARAN={},CIDSEQ=0,PRESSN=null,PRESSUP=0,SPRITES={},IMGS3={},LW=0;
function easeOC(p){return 1-Math.pow(1-p,3)}
function pressScale(it){if(!PRESSN||it.n!==PRESSN||RM)return 1;if(!PRESSUP)return 0.97;var p=Math.min(1,(performance.now()-PRESSUP)/120);return 0.97+0.03*easeOC(p)}
function animTick(){var now=performance.now(),active=0;for(var k in CARAN){if(now-CARAN[k].t0<460)active=1;else delete CARAN[k]}if(!RM&&now-ENTER0<270)active=1;if(PRESSN&&PRESSUP&&now-PRESSUP<140)active=1;${t.fx?"FXLOOP=1;var fxA=FXON&&!RM;if(FXLAST){var fdt=now-FXLAST;FXEMA=FXEMA*0.92+fdt*0.08;if(FXEMA>26){FXSLOW++;if(FXSLOW>50&&FXSCALE>0.25){FXSCALE=Math.max(0.25,FXSCALE*0.8);FXSLOW=0}}else if(FXEMA<17&&FXSLOW>0)FXSLOW--}FXLAST=now;":""}if(active){layout();draw();requestAnimationFrame(animTick)}${t.fx?"else if(fxA){draw();requestAnimationFrame(animTick)}":""}else{${t.fx?"FXLOOP=0;FXLAST=0;":""}if(PRESSN&&PRESSUP){PRESSN=null;draw()}}}
function animKick(){requestAnimationFrame(animTick)}
function carSet(n,idx){var from=n._off||0;n.idx=idx;layout();var target=n._off||0;if(RM||from===target){draw();return}CARAN[n._cid]={from:from,t0:performance.now()};layout();draw();animKick()}
function computeHover(px,py){PX=px;PY=py;var ns={};for(var i=0;i<items.length;i++){var it=items[i];if(!it.hov&&!it.act&&!it.act2)continue;var iy=(it.st||0)===0?it.y-SY:it.y;if(px>=it.x&&px<=it.x+it.w&&py>=iy&&py<=iy+it.h)ns[i]=1}var changed=0;for(var k in ns)if(!HOVSET[k])changed=1;for(var k2 in HOVSET)if(!ns[k2])changed=1;HOVSET=ns;if(changed||SELN)draw()}
function hitAt(px,py){for(var i=hits.length-1;i>=0;i--){var h=hits[i];if(h.st&&px>=h.x&&px<=h.x+h.w&&py>=h.y&&py<=h.y+h.h)return i}var y=py+window.scrollY;for(var j=hits.length-1;j>=0;j--){var h2=hits[j];if(!h2.st&&px>=h2.x&&px<=h2.x+h2.w&&y>=h2.y&&y<=h2.y+h2.h)return j}return -1}
function scrollToY(y){if(window.scrollTo)window.scrollTo(0,Math.max(0,y));SY=window.scrollY||0;drawMain()}
function ensureVisible(h){SY=window.scrollY||0;if(h.st){draw();return}var top=HDRH+8,bot=H-(CBAR?84:10);if(h.y<SY+top)scrollToY(h.y-top-2);else if(h.y+h.h>SY+bot)scrollToY(h.y+h.h-bot+2);else draw()}
function findForm(n){if(n.t==='form')return n;if(n.c){for(var i=0;i<n.c.length;i++){var f=findForm(n.c[i]);if(f)return f}}if(n.t==='tabs'){for(var ti=0;ti<n.tabs.length;ti++){var tf=findForm({c:n.tabs[ti].c});if(tf)return tf}}if(n.t==='acc'){for(var ai=0;ai<n.items.length;ai++){var af=findForm({c:n.items[ai].c});if(af)return af}}return null}
${t.form?`function collectInputs(nodes,out){for(var i=0;i<nodes.length;i++){var c=nodes[i];if(c.t==='in'${t.showif?"&&!(c.sif&&!sifMatch(c.sif))":""})out.push(c);if(c.c)collectInputs(c.c,out);if(c.t==='tabs'){for(var ti2=0;ti2<c.tabs.length;ti2++)collectInputs(c.tabs[ti2].c,out)}if(c.t==='acc'){for(var ai2=0;ai2<c.items.length;ai2++)collectInputs(c.items[ai2].c,out)}}return out}
function syncFormStatus(f){try{var st=document.querySelector('[data-kelik-form-status="'+(f.fid||0)+'"]');if(st){st.textContent=f.msg||'';st.setAttribute('data-kelik-state',f.st===2?'ok':f.st===3?'error':'sending')}}catch(e){}}
function submitForm(f){var ins=collectInputs(f.c,[]);var ok=true;for(var i=0;i<ins.length;i++){var c=ins[i];c.inv=c.req&&!String(c.v||'').trim()?1:0;if(c.inv)ok=false}if(!ok){f.st=3;f.msg='Please complete the highlighted fields.';syncFormStatus(f);layout();draw();return}if(!f.act||!f.cfg){f.st=3;f.msg='This form is not connected to an inbox yet, so your message was not sent.';syncFormStatus(f);layout();draw();return}${t.routed?"if(f.st===1)return;f.st=1;f.msg='Sending\\u2026';syncFormStatus(f);layout();draw();var all={};for(var j=0;j<ins.length;j++)all[ins[j].name]=String(ins[j].v||'');function send(u,data){return fetch(u,{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(data)}).then(function(r){return r.text().then(function(t){var j=null;try{j=JSON.parse(t)}catch(x){}return r.ok&&(!j||j.success!==false)})})}var jobs;if(f.dst&&f.dst.length){jobs=f.dst.map(function(d){var data={};for(var a=0;a<d.f.length;a++){var kk=d.f[a];if(kk in all)data[kk]=all[kk]}data.botcheck='';if(d.w){if(f.key)data.access_key=f.key;if(f.subj)data.subject=f.subj}return send(d.u,data)})}else{var data={};for(var k2 in all)data[k2]=all[k2];data.botcheck='';if(f.key)data.access_key=f.key;if(f.subj)data.subject=f.subj;jobs=[send(f.act,data)]}Promise.all(jobs).then(function(oks){if(oks.every(function(o){return o})){f.st=2;f.msg=f.ok||'Thank you! Your message has been received.';for(var k=0;k<ins.length;k++)ins[k].v=''}else{f.st=3;f.msg=f.err||'Sorry \\u2014 your message could not be sent. Please try again or contact us directly.'}syncFormStatus(f);layout();draw()}).catch(function(){f.st=3;f.msg=f.err||'Sorry \\u2014 your message could not be sent. Please try again or contact us directly.';syncFormStatus(f);layout();draw()})}":"if(f.st===1)return;f.st=1;f.msg='Sending\\u2026';syncFormStatus(f);layout();draw();var data={};for(var j=0;j<ins.length;j++)data[ins[j].name]=String(ins[j].v||'');data.botcheck='';if(f.key)data.access_key=f.key;if(f.subj)data.subject=f.subj;fetch(f.act,{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(data)}).then(function(r){return r.text().then(function(t){var j=null;try{j=JSON.parse(t)}catch(x){}return{ok:r.ok,j:j}})}).then(function(res){if(res.ok&&(!res.j||res.j.success!==false)){f.st=2;f.msg=f.ok||'Thank you! Your message has been received.';for(var k=0;k<ins.length;k++)ins[k].v=''}else{f.st=3;f.msg=f.err||'Sorry \\u2014 your message could not be sent. Please try again or contact us directly.'}syncFormStatus(f);layout();draw()}).catch(function(){f.st=3;f.msg=f.err||'Sorry \\u2014 your message could not be sent. Please try again or contact us directly.';syncFormStatus(f);layout();draw()})}"}
`:`function submitForm(){}
`}
function activate(h){if(!h){if(SELN){SELN=null;layout();draw()}return}var n=h.n;
 if(h.kind==='selopt'){n.v=h.val;n.inv=0;SELN=null;layout();draw();return}
 if(h.kind==='in'&&n.type==='SELECT'){SELN=SELN===n?null:n;layout();draw();return}
 if(SELN){SELN=null;layout();draw()}
 if(h.kind==='menu'||h.kind==='sbmenu'){n.open=n.open?0:1;layout();focusIdx=-1;for(var mi=0;mi<hits.length;mi++){if(hits[mi].kind===h.kind&&hits[mi].n===n){focusIdx=mi;break}}draw();return}
${t.tabs?` if(h.kind==='tab'){n._act=h.act;layout();ixFocusNode(n,'tab',h.act);draw();return}
`:""}${t.acc?` if(h.kind==='acc'){if(!n._open)n._open={};if(n.multi){n._open[h.act]=n._open[h.act]?0:1}else{var was=n._open[h.act];n._open={};if(!was)n._open[h.act]=1}layout();ixFocusNode(n,'acc',h.act);draw();return}
`:""}${t.modal?` if(h.kind==='mclose'||h.kind==='mback'){ixCloseModal();return}
 if(h.kind==='mcard'){return}
`:""} if(h.kind==='a'){${t.ix?"if(n.href&&n.href.charAt(0)==='#'&&n.href.length>1){ixAnchor(n.href.slice(1));return}":""}location.assign(n.href);return}
${t.carousel?` if(h.kind==='car'){if(h.act==='prev')carGo(n,-1);else if(h.act==='next')carGo(n,1);else if(n.st&&n.st.nowrap)carSet(n,h.act);else{var clen=n.slides.length,ccur=((n.idx||0)%clen+clen)%clen,ctgt=((h.act%clen)+clen)%clen,cdist=Math.abs(ctgt-ccur);carAnim(n,ccur,ctgt,ctgt>=ccur?1:-1,Math.max(1,cdist),0)}return}
`:""} if(h.kind==='vid'){var v=vidFor(n.src);if(v.paused){v.play();(function loop(){draw();if(!v.paused)requestAnimationFrame(loop)})()}else{v.pause();draw()}return}
 if(h.kind==='btn'){${t.ix?"if(n.ix){ixActivate(n);return}":""}if(n.sub){var f=findForm({c:S});if(f)submitForm(f);return}
  if(n.act==='OPEN_CONTACT'){var f2=findForm({c:S});if(f2&&formY>=0){scrollToY(formY-20);if(firstInput>=0){focusIdx=firstInput;ensureVisible(hits[focusIdx])}}else{location.assign('mailto:info@zee-developers.co.uk')}return}
  if(n.act==='SUBMIT_FORM'){var f3=findForm({c:S});if(f3)submitForm(f3)}}}
${e?`cv.addEventListener('click',function(e){if(PD&&(PD.moved||window.scrollY!==PD.sy))return;var r=cv.getBoundingClientRect();var px=e.clientX-r.left,py=e.clientY-r.top;var reg=eregAt(px,py);if(reg){openEditor(reg);return}var i=hitAt(px,py);focusIdx=i;syncEF();if(i>=0)activate(hits[i]);draw()});
cv.addEventListener('mousemove',function(e){var r=cv.getBoundingClientRect();var px=e.clientX-r.left,py=e.clientY-r.top;if(eregAt(px,py)){cv.style.cursor='text';return}computeHover(px,py);var i=hitAt(px,py);if(i!==hoverIdx){hoverIdx=i;cv.style.cursor=i>=0?'pointer':'default'}});`:`cv.addEventListener('click',function(e){if(PD&&(PD.moved||window.scrollY!==PD.sy))return;var r=cv.getBoundingClientRect();var i=hitAt(e.clientX-r.left,e.clientY-r.top);focusIdx=i;if(i>=0)activate(hits[i]);draw()});
cv.addEventListener('mousemove',function(e){var r=cv.getBoundingClientRect();var px=e.clientX-r.left,py=e.clientY-r.top;computeHover(px,py);var i=hitAt(px,py);if(i!==hoverIdx){hoverIdx=i;cv.style.cursor=i>=0?'pointer':'default'}${t.carousel?"for(var ci2=0;ci2<cars.length;ci2++){var cc=cars[ci2];cc.n.hov=(px>=cc.x&&px<=cc.x+cc.w&&py+window.scrollY>=cc.y&&py+window.scrollY<=cc.y+cc.h)?1:0}":""}});`}
${t.carousel?`function dirLock(dx,dy){var ax=Math.abs(dx),ay=Math.abs(dy);if(ax<8&&ay<8)return 0;return ax>ay?1:-1}
`:""}window.addEventListener('scroll',scheduleDraw,{passive:true});
cv.addEventListener('pointerdown',function(e){FVMOD=0;var pr=cv.getBoundingClientRect();computeHover(e.clientX-pr.left,e.clientY-pr.top);ACTSET={};for(var ak in HOVSET)ACTSET[ak]=1;PRESSN=null;for(var pk in HOVSET){var pit=items[pk];if(pit&&(pit.k==='pill'||pit.k==='btn')){PRESSN=pit.n;PRESSUP=0;break}}draw();PD={x:e.clientX,y:e.clientY,sy:window.scrollY,moved:0${t.carousel?",lock:0,car:null":""}};${t.carousel?"var py2=e.clientY+window.scrollY;for(var ci4=0;ci4<cars.length;ci4++){var cc4=cars[ci4];if(e.clientX>=cc4.x&&e.clientX<=cc4.x+cc4.w&&py2>=cc4.y&&py2<=cc4.y+cc4.h){PD.car=cc4;break}}":""}});
cv.addEventListener('pointermove',function(e){if(!PD)return;var dx=e.clientX-PD.x,dy=e.clientY-PD.y;if(Math.abs(dx)>10||Math.abs(dy)>10)PD.moved=1;${t.carousel?"if(PD.car&&!PD.lock){PD.lock=dirLock(dx,dy);if(PD.lock===1){CDRAG=PD.car;try{cv.setPointerCapture(e.pointerId)}catch(_){}}}if(CDRAG){var noff=Math.max(-340,Math.min(340,dx)),dd=noff-CDRAG.off;if(dd){for(var di=CDRAG.m0;di<CDRAG.m1;di++)items[di].x+=dd;CDRAG.off=noff;drawMain()}}":""}});
${t.carousel?`function endPointer(cancelled){if(CDRAG){var rec=CDRAG,off=rec.off;CDRAG=null;if(off){for(var di2=rec.m0;di2<rec.m1;di2++)items[di2].x-=off;rec.off=0}if(!cancelled&&off<-40){carGo(rec.n,1,-off);rec.n.pauseUntil=Date.now()+9000}else if(!cancelled&&off>40){carGo(rec.n,-1,-off);rec.n.pauseUntil=Date.now()+9000}else if(off&&!(rec.n.st&&rec.n.st.nowrap)){var cl2=rec.n.slides.length,cc2=((rec.n.idx||0)%cl2+cl2)%cl2;carAnim(rec.n,cc2,cc2,1,0,-off)}else drawMain()}}
cv.addEventListener('pointerup',function(){if(Object.keys(ACTSET).length){ACTSET={};draw()}if(PRESSN){PRESSUP=performance.now();animKick()}endPointer(false)});
cv.addEventListener('pointercancel',function(){if(PD)PD.moved=1;endPointer(true)});`:""}
${e?`cv.addEventListener('keydown',function(e){
 if(e.key==='Tab')FVMOD=1;
 if(editing>=0)return;
${t.modal?` if(e.key==='Escape'&&MODAL){ixCloseModal();return}
`:""}${t.menu||t.sidebar?` if(e.key==='Escape'){if(closeMenus(S)){layout();focusIdx=-1;draw()}return}
`:""} if(e.key==='Tab'){e.preventDefault();if(!foc.length)return;if(e.shiftKey){if(efIdx<=0){efIdx=-1;focusIdx=-1;draw();document.getElementById('kelik-reader').focus();return}efIdx-=1}else{if(efIdx>=foc.length-1){efIdx=-1;focusIdx=-1;draw();document.getElementById('kelik-reader').focus();return}efIdx+=1}focusFoc();return}
 var h=focusIdx>=0?hits[focusIdx]:null;
 if(h&&h.kind==='in'&&h.n.type==='SELECT'){var sn=h.n;if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();var sopts=sn.opts||[];var scur=sopts.indexOf(sn.v||'');var snxt=e.key==='ArrowDown'?Math.min(sopts.length-1,scur+1):Math.max(0,scur-1);sn.v=sopts[snxt]||'';sn.inv=0;${t.showif?"layout();":""}draw();return}if(e.key==='Enter'||e.key===' '){e.preventDefault();SELN=SELN===sn?null:sn;layout();draw();return}if(e.key==='Escape'){SELN=null;layout();draw();return}return}
 if(e.key==='Enter'){var fe=efIdx>=0?foc[efIdx]:null;if(fe&&fe.e>=0){openEditor(regById(fe.e));return}if(h&&h.kind==='in'){var f=findForm({c:S});if(f)submitForm(f)}else if(h){activate(h)}return}
 if(e.key===' '||e.key==='Spacebar'){e.preventDefault();var fe2=efIdx>=0?foc[efIdx]:null;if(fe2&&fe2.e>=0){openEditor(regById(fe2.e));return}if(h&&h.kind==='in'){h.n.v=String(h.n.v||'')+' ';h.n.inv=0;${t.showif?"layout();":""}draw()}else if(h){activate(h)}else{scrollToY(window.scrollY+H*0.9)}return}
 if(h&&h.kind==='in'){if(e.key==='Backspace'){h.n.v=String(h.n.v||'').slice(0,-1);h.n.inv=0;e.preventDefault();${t.showif?"layout();":""}draw()}else if(e.key.length===1){h.n.v=String(h.n.v||'')+e.key;h.n.inv=0;${t.showif?"layout();":""}draw()}return}
 ${t.carousel?`if(h&&h.kind==='car'&&(e.key==='ArrowLeft'||e.key==='ArrowRight')){e.preventDefault();carGo(h.n,e.key==='ArrowRight'?1:-1);return}
 `:""}if(e.key==='PageDown'||e.key==='ArrowDown'){e.preventDefault();scrollToY(window.scrollY+H*0.9)}else if(e.key==='PageUp'||e.key==='ArrowUp'){e.preventDefault();scrollToY(window.scrollY-H*0.9)}});`:`cv.addEventListener('keydown',function(e){
 if(e.key==='Tab')FVMOD=1;
${t.modal?` if(e.key==='Escape'&&MODAL){ixCloseModal();return}
`:""}${t.menu||t.sidebar?` if(e.key==='Escape'){if(closeMenus(S)){layout();focusIdx=-1;draw()}return}
`:""} if(e.key==='Tab'){e.preventDefault();if(!hits.length)return;if(e.shiftKey){if(focusIdx<=0){${t.modal?"if(MODAL){focusIdx=hits.length-1;ensureVisible(hits[focusIdx]);return}":""}focusIdx=-1;draw();document.getElementById('kelik-reader').focus();return}focusIdx-=1}else{if(focusIdx>=hits.length-1){${t.modal?"if(MODAL){focusIdx=0;ensureVisible(hits[focusIdx]);return}":""}focusIdx=-1;draw();document.getElementById('kelik-reader').focus();return}focusIdx+=1}${t.carousel?"carPause();":""}ensureVisible(hits[focusIdx]);return}
 var kh=focusIdx>=0?hits[focusIdx]:null;
${t.tabs?` if(kh&&kh.kind==='tab'&&(e.key==='ArrowRight'||e.key==='ArrowLeft'||e.key==='Home'||e.key==='End')){e.preventDefault();var tn=kh.n,tl=tn.tabs.length,ta=e.key==='Home'?0:e.key==='End'?tl-1:(kh.act+(e.key==='ArrowRight'?1:-1)+tl)%tl;tn._act=ta;layout();ixFocusNode(tn,'tab',ta);draw();return}
`:""}${t.acc?` if(kh&&kh.kind==='acc'&&(e.key==='ArrowDown'||e.key==='ArrowUp')){e.preventDefault();var an=kh.n,ahs=[];for(var ahi=0;ahi<hits.length;ahi++){if(hits[ahi].kind==='acc'&&hits[ahi].n===an)ahs.push(ahi)}var cur=ahs.indexOf(focusIdx);var nx2=e.key==='ArrowDown'?Math.min(ahs.length-1,cur+1):Math.max(0,cur-1);if(ahs[nx2]!==undefined){focusIdx=ahs[nx2];ensureVisible(hits[focusIdx])}return}
`:""}
 var h=focusIdx>=0?hits[focusIdx]:null;
 if(h&&h.kind==='in'&&h.n.type==='SELECT'){var sn=h.n;if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();var sopts=sn.opts||[];var scur=sopts.indexOf(sn.v||'');var snxt=e.key==='ArrowDown'?Math.min(sopts.length-1,scur+1):Math.max(0,scur-1);sn.v=sopts[snxt]||'';sn.inv=0;${t.showif?"layout();":""}draw();return}if(e.key==='Enter'||e.key===' '){e.preventDefault();SELN=SELN===sn?null:sn;layout();draw();return}if(e.key==='Escape'){SELN=null;layout();draw();return}return}
 if(e.key==='Enter'){if(h&&h.kind==='in'){var f=findForm({c:S});if(f)submitForm(f)}else if(h){activate(h)}return}
 if(e.key===' '||e.key==='Spacebar'){e.preventDefault();if(h&&h.kind==='in'){h.n.v=String(h.n.v||'')+' ';h.n.inv=0;${t.showif?"layout();":""}draw()}else if(h){activate(h)}else{scrollToY(window.scrollY+H*0.9)}return}
 if(h&&h.kind==='in'){if(e.key==='Backspace'){h.n.v=String(h.n.v||'').slice(0,-1);h.n.inv=0;e.preventDefault();${t.showif?"layout();":""}draw()}else if(e.key.length===1){h.n.v=String(h.n.v||'')+e.key;h.n.inv=0;${t.showif?"layout();":""}draw()}return}
 ${t.carousel?`if(h&&h.kind==='car'&&(e.key==='ArrowLeft'||e.key==='ArrowRight')){e.preventDefault();carGo(h.n,e.key==='ArrowRight'?1:-1);return}
 `:""}if(e.key==='PageDown'||e.key==='ArrowDown'){e.preventDefault();scrollToY(window.scrollY+H*0.9)}else if(e.key==='PageUp'||e.key==='ArrowUp'){e.preventDefault();scrollToY(window.scrollY-H*0.9)}});`}
setInterval(function(){caretOn=!caretOn;if(focusIdx>=0&&hits[focusIdx]&&hits[focusIdx].kind==='in')drawMain()},530);
${t.carousel?`setInterval(function(){for(var i=0;i<cars.length;i++){var c=cars[i];if(c.n.st&&c.n.st.nowrap)continue;if(!c.n.hov&&!c.n.foc&&!(c.n.pauseUntil&&Date.now()<c.n.pauseUntil)&&c.n.slides.length>1){carGo(c.n,1)}}},5000);
`:""}window.addEventListener('resize',function(){setup();layout();draw()});
${t.ix?`ixInit();
`:""}${t.dyn?`setInterval(function(){layout();draw()},${t.countdown?"1000":"60000"});
`:""}${t.fonts?"setup();layout();var kFontDone=0;function kFontReady(){if(kFontDone)return;kFontDone=1;layout();draw()}try{if(document.fonts&&document.fonts.ready){document.fonts.ready.then(kFontReady);setTimeout(kFontReady,800)}else kFontReady()}catch(_){kFontReady()}":"setup();layout();draw();animKick();"}
`}var Fa="#kelik-reader{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap;border:0;padding:0}#kelik-reader:focus-visible,body.kelik-reader #kelik-reader{position:fixed;bottom:14px;right:14px;z-index:10;width:auto;height:auto;clip:auto;clip-path:none;white-space:normal;font:14px system-ui;padding:8px 14px;border:1px solid #888;border-radius:999px;background:#fff;color:#111;cursor:pointer;box-shadow:0 6px 20px rgba(0,0,0,.25)}#kelik-reader:focus-visible{outline:3px solid #0b57d0;outline-offset:2px}body.kelik-reader{overflow:auto}body.kelik-reader canvas,body.kelik-reader::after{display:none}body.kelik-reader .kelik-mirror{position:static;width:auto;height:auto;overflow:visible;clip:auto;clip-path:none;white-space:normal;max-width:760px;margin:0 auto;padding:24px 20px 48px;font:16px/1.6 system-ui,-apple-system,'Segoe UI',Roboto,Arial,sans-serif;color:#111;background:#fff}body.kelik-reader .kelik-mirror h1{font-size:2em;line-height:1.2}body.kelik-reader .kelik-mirror h2{font-size:1.5em;line-height:1.25}body.kelik-reader .kelik-mirror h3{font-size:1.17em}body.kelik-reader .kelik-mirror a{color:#0b57d0}body.kelik-reader .kelik-mirror nav a{margin-right:14px}body.kelik-reader .kelik-mirror aside a{display:block;padding:4px 0}body.kelik-reader .kelik-mirror img{max-width:100%;height:auto}body.kelik-reader .kelik-mirror input{display:block;margin:4px 0 14px;padding:8px;font:inherit;width:100%;max-width:420px;box-sizing:border-box}body.kelik-reader .kelik-mirror button{padding:8px 16px;font:inherit;cursor:pointer}body.kelik-reader .kelik-mirror table{border-collapse:collapse}body.kelik-reader .kelik-mirror th,body.kelik-reader .kelik-mirror td{border:1px solid #ccc;padding:6px 10px;text-align:left}body.kelik-reader .kelik-mirror pre{overflow:auto;background:#f4f4f4;padding:12px}",yd="html,body{margin:0;padding:0;overflow-anchor:none}canvas{display:block;position:fixed;left:0;top:0}#z{touch-action:pan-y}#zo{pointer-events:none}body::after{content:'';display:block;height:var(--kh,0)}*{-webkit-tap-highlight-color:transparent}:focus:not(:focus-visible){outline:none}.k-skip,.kelik-live,.kelik-mirror{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap}.k-skip:focus-visible{position:fixed;left:10px;top:10px;width:auto;height:auto;clip:auto;clip-path:none;z-index:11;background:#fff;color:#111;padding:10px 16px;border:2px solid #0b57d0;border-radius:6px;font:14px system-ui,sans-serif}@media(max-width:759px){#kelik-reader:focus-visible,body.kelik-reader #kelik-reader{padding:6px 11px}}"+Fa;function Ia(t,e){let n=e&&/^#[0-9a-fA-F]{3,8}$/.test(e.trim())?`body{background:${e.trim()}}`:"";return yd+n+(t?"@media(max-width:759px){#kelik-reader:focus-visible,body.kelik-reader #kelik-reader{bottom:88px}}":"")}var Ra="html,body{overflow:auto}#kelik-reader{display:none}.kelik-mirror{position:static;width:auto;height:auto;overflow:visible;clip:auto;clip-path:none;white-space:normal}",rs=`
var rb=document.getElementById('kelik-reader');
var savedY=0;
function setReader(on){if(on)savedY=window.scrollY;document.body.classList.toggle('kelik-reader',on);rb.setAttribute('aria-pressed',on?'true':'false');rb.textContent=on?'Canvas view':'Reader view';if(!on){setup();layout();window.scrollTo(0,savedY);draw()}}
rb.addEventListener('click',function(){setReader(!document.body.classList.contains('kelik-reader'))});
if(location.hash.indexOf('reader')>=0)setReader(true);
var fm=/focus=([0-9]+)/.exec(location.hash);if(fm&&hits.length){FVMOD=1;focusIdx=Math.min(parseInt(fm[1],10),hits.length-1);ensureVisible(hits[focusIdx]);draw()}
window.__kelik={focusOrder:function(){return hits.map(function(h){return h.kind})},hits:function(){return hits.map(function(h){return {kind:h.kind,x:h.x,y:h.y,w:h.w,h:h.h,act:h.act===undefined?null:h.act,id:(h.n&&h.n.id)||null}})},ix:function(){return {modal:(typeof MODAL!=='undefined')?MODAL:null,open:(typeof IX!=='undefined')?IX.open:{}}},reader:function(){return document.body.classList.contains('kelik-reader')},stats:function(){return {draws:STATS.draws,scrollDraws:STATS.scrollDraws,mainItems:STATS.mainItems,overlayItems:STATS.overlayItems,contentH:contentH,hdrH:HDRH}},items:function(){return items.map(function(it){var o={k:it.k};['x','y','w','h','txt','font','color','bg','fg','r','bd','lines','alt','st','on'].forEach(function(f){if(it[f]!==undefined)o[f]=it[f]});return o})},theme:function(){return T}};
`,Pa='<button id="kelik-reader" type="button" aria-pressed="false">Reader view</button>',Da="#kelik-editbar{position:fixed;top:48px;right:8px;z-index:10;display:flex;gap:6px;align-items:center;font:14px system-ui,sans-serif;background:#fff;color:#111;border:1px solid #888;border-radius:6px;padding:6px 8px}#kelik-editbar button{font:inherit;padding:4px 10px;border:1px solid #888;border-radius:6px;background:#fff;color:#111;cursor:pointer}#kelik-editbar button:focus-visible{outline:3px solid #0b57d0;outline-offset:2px}#kelik-edit-state{color:#555;font-size:13px}#kelik-editor{position:fixed;z-index:20;display:none;box-sizing:border-box;padding:6px 8px;border:2px solid #0b57d0;border-radius:6px;background:#fff;color:#111;resize:both}body.kelik-reader #kelik-editbar,body.kelik-reader #kelik-editor{display:none!important}",$a='<div id="kelik-editbar" role="toolbar" aria-label="Edit mode" title="Edit mode: click any text to edit it. Text-only editing \u2014 blocks cannot be added or removed."><span id="kelik-edit-state">No changes</span><button id="kelik-edit-save" type="button">Save .kelik</button><button id="kelik-edit-copy" type="button">Copy source</button><button id="kelik-edit-reset" type="button">Reset</button></div>',Ba=`
${La}
var esrc=ED.src,espans=[],ereg=[],foc=[],efIdx=-1,editing=-1,enodes={},eta=null;
function cloneSpans(){espans=ED.spans.map(function(s){return {id:s.id,kind:s.kind,start:s.start,end:s.end,line:s.line,column:s.column,endLine:s.endLine,endColumn:s.endColumn,text:s.text}})}
cloneSpans();
function regById(id){for(var i=0;i<ereg.length;i++)if(ereg[i].e===id)return ereg[i];return null}
function hitIndexOf(n){for(var i=0;i<hits.length;i++)if(hits[i].n===n)return i;return -1}
function collectNodes(nodes){for(var i=0;i<nodes.length;i++){var n=nodes[i];if((n.t==='h'||n.t==='p'||n.t==='li'||n.t==='code'||n.t==='a'||n.t==='btn')&&n.e!==undefined&&n.e>=0)enodes[n.e]={n:n};if(n.t==='table'&&n.er){for(var r=0;r<n.er.length;r++)for(var c=0;c<n.er[r].length;c++)if(n.er[r][c]>=0)enodes[n.er[r][c]]={n:n,r:r,c:c}}if(n.t==='car'){for(var s=0;s<n.slides.length;s++)if(n.slides[s].e!==undefined&&n.slides[s].e>=0)enodes[n.slides[s].e]={n:n,s:s}}if(n.c)collectNodes(n.c);if(n.ops)collectNodes(n.ops);if(n.t==='tabs'){for(var t2=0;t2<n.tabs.length;t2++)collectNodes(n.tabs[t2].c)}if(n.t==='acc'){for(var a2=0;a2<n.items.length;a2++)collectNodes(n.items[a2].c)}}}
function buildFoc(nodes){for(var i=0;i<nodes.length;i++){var n=nodes[i];if(n.t==='a'||n.t==='btn'){foc.push({e:(n.e===undefined?-1:n.e),hit:hitIndexOf(n)})}else if(n.t==='h'||n.t==='p'||n.t==='li'||n.t==='code'){if(n.e!==undefined&&n.e>=0)foc.push({e:n.e,hit:-1})}else if(n.t==='in'||n.t==='vid'){foc.push({e:-1,hit:hitIndexOf(n)})}else if(n.t==='car'){foc.push({e:-1,hit:hitIndexOf(n)});for(var s=0;s<n.slides.length;s++)if(n.slides[s].e!==undefined&&n.slides[s].e>=0)foc.push({e:n.slides[s].e,hit:-1})}else if(n.t==='table'){if(n.er)for(var r=0;r<n.er.length;r++)for(var c=0;c<n.er[r].length;c++)if(n.er[r][c]>=0)foc.push({e:n.er[r][c],hit:-1})}else if(n.t==='box'||n.t==='form'||n.t==='modal'){buildFoc(n.c)}else if(n.t==='plugin'){buildFoc(n.ops);buildFoc(n.c)}else if(n.t==='tabs'){foc.push({e:-1,hit:hitIndexOf(n)});for(var tb=0;tb<n.tabs.length;tb++)buildFoc(n.tabs[tb].c)}else if(n.t==='acc'){foc.push({e:-1,hit:hitIndexOf(n)});for(var ab=0;ab<n.items.length;ab++)buildFoc(n.items[ab].c)}}}
function fsOf(f){var m=/([0-9.]+)px/.exec(f||'');return m?parseFloat(m[1]):16}
function buildEdit(){ereg=[];foc=[];enodes={};collectNodes(S);for(var i=0;i<items.length;i++){var it=items[i];if(it.k==='tx'&&it.e>=0&&it.lines.length){cx.font=it.font;cx.letterSpacing=(it.ls||0)+'px';var mn=1e9,mx=-1e9;for(var j=0;j<it.lines.length;j++){var ln=it.lines[j];if(ln.x<mn)mn=ln.x;var w2=ln.x+cx.measureText(ln.s).width;if(w2>mx)mx=w2}var lh=it.lines.length>1?it.lines[1].y-it.lines[0].y:fsOf(it.font)*1.5;ereg.push({e:it.e,x:mn-4,y:it.lines[0].y-2,w:mx-mn+8,h:lh*it.lines.length+4,font:it.font})}else if((it.k==='a'||it.k==='btn'||it.k==='slink'||it.k==='code'||it.k==='pill')&&it.e>=0){ereg.push({e:it.e,x:it.x,y:it.y,w:it.w,h:it.h,font:it.font})}else if(it.k==='trow'){for(var tc=0;tc<it.cells.length;tc++){var cell=it.cells[tc];if(cell.e>=0)ereg.push({e:cell.e,x:cell.x,y:it.y,w:cell.w,h:it.h,font:it.font})}}}buildFoc(S)}
function eregAt(px,py){var y=py+SY;for(var i=ereg.length-1;i>=0;i--){var r=ereg[i];if(px>=r.x&&px<=r.x+r.w&&y>=r.y&&y<=r.y+r.h)return r}return null}
function drawEditFocus(){if(typeof efIdx==='undefined'||efIdx<0||!foc)return;var f=foc[efIdx];if(!f||f.hit>=0||f.e<0)return;var r=regById(f.e);if(!r)return;cx.lineWidth=2;cx.strokeStyle='#111111';cx.strokeRect(r.x-6,r.y-6,r.w+12,r.h+12);cx.lineWidth=3;cx.strokeStyle='#ffffff';cx.strokeRect(r.x-4,r.y-4,r.w+8,r.h+8);cx.lineWidth=2;cx.strokeStyle='#0b57d0';cx.strokeRect(r.x-2,r.y-2,r.w+4,r.h+4)}
function ensureReg(r){if(r.y<SY)scrollToY(r.y-10);else if(r.y+r.h>SY+H)scrollToY(r.y+r.h-H+10);else draw()}
function focusFoc(){var f=foc[efIdx];if(!f)return;focusIdx=f.hit;if(f.hit>=0&&hits[f.hit])ensureVisible(hits[f.hit]);else{var r=regById(f.e);if(r)ensureReg(r);else draw()}}
function syncEF(){efIdx=-1;for(var i=0;i<foc.length;i++)if(focusIdx>=0&&foc[i].hit===focusIdx){efIdx=i;break}}
function nodeText(e){var en=enodes[e];if(!en)return '';return en.n.t==='table'?en.n.rows[en.r][en.c]:en.n.t==='car'?en.n.slides[en.s].cap:en.n.x}
function setNodeText(e,txt){var en=enodes[e];if(!en)return;if(en.n.t==='table')en.n.rows[en.r][en.c]=txt;else if(en.n.t==='car')en.n.slides[en.s].cap=txt;else en.n.x=txt}
function setDirty(){var el=document.getElementById('kelik-edit-state');if(el)el.textContent=esrc!==ED.src?'\\u25cf Unsaved changes':'No changes'}
function openEditor(reg){if(!reg)return;if(editing>=0)commitEditor();ensureReg(reg);reg=regById(reg.e)||reg;if(!eta){eta=document.createElement('textarea');eta.id='kelik-editor';eta.setAttribute('aria-label','Edit text');document.body.appendChild(eta);eta.addEventListener('keydown',function(ev){if(ev.key==='Enter'&&!ev.shiftKey){ev.preventDefault();commitEditor()}else if(ev.key==='Escape'){ev.preventDefault();cancelEditor()}else if(ev.key==='Tab'){ev.preventDefault();commitEditor();if(efIdx<foc.length-1){efIdx+=1;focusFoc()}}});eta.addEventListener('blur',function(){if(editing>=0)commitEditor()})}editing=reg.e;efIdx=-1;for(var i=0;i<foc.length;i++)if(foc[i].e===reg.e){efIdx=i;break}var cr=cv.getBoundingClientRect();eta.value=nodeText(reg.e);var ew=Math.max(240,Math.min(reg.w+32,W-reg.x-12));var ex=reg.x;if(ex+ew>W-8)ex=Math.max(8,W-ew-8);eta.style.display='block';eta.style.left=(cr.left+ex)+'px';eta.style.top=(cr.top+reg.y-SY)+'px';eta.style.width=ew+'px';eta.style.height=Math.max(40,reg.h+22)+'px';eta.style.font=reg.font;eta.style.lineHeight='1.3';eta.focus();eta.setSelectionRange(eta.value.length,eta.value.length)}
function hideEditor(){if(eta)eta.style.display='none'}
function commitEditor(){if(editing<0)return;var e=editing;editing=-1;var txt=eta?eta.value:nodeText(e);hideEditor();var sp=espans[e];if(sp&&txt!==sp.text){var oldStart=sp.start;var r=kApply(esrc,sp,txt);esrc=r[0];var delta=r[1];for(var i=0;i<espans.length;i++){if(espans[i].id===e){espans[i].end=r[2];espans[i].text=txt}else if(espans[i].start>oldStart){espans[i].start+=delta;espans[i].end+=delta}}setNodeText(e,txt)}setDirty();layout();draw();cv.focus()}
function cancelEditor(){editing=-1;hideEditor();draw();cv.focus()}
function saveSource(){if(editing>=0)commitEditor();var blob=new Blob([esrc],{type:'text/plain;charset=utf-8'});var a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=ED.file||'page.kelik';document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(a.href)},2000)}
function copySource(){if(editing>=0)commitEditor();var done=function(){var el=document.getElementById('kelik-edit-state');if(el)el.textContent='Source copied'};if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(esrc).then(done,function(){})}else{var t=document.createElement('textarea');t.value=esrc;document.body.appendChild(t);t.select();try{document.execCommand('copy')}catch(err){}t.remove();done()}}
function resetSource(){if(editing>=0){editing=-1;hideEditor()}esrc=ED.src;cloneSpans();for(var i=0;i<espans.length;i++)setNodeText(espans[i].id,espans[i].text);setDirty();layout();draw();cv.focus()}
document.getElementById('kelik-edit-save').addEventListener('click',saveSource);
document.getElementById('kelik-edit-copy').addEventListener('click',copySource);
document.getElementById('kelik-edit-reset').addEventListener('click',resetSource);
buildEdit();setDirty();draw();
var em=/edit=([0-9]+)/.exec(location.hash);if(em){var er0=regById(parseInt(em[1],10));if(er0)openEditor(er0)}
window.__kelikEdit={open:function(id){var r=regById(id);if(r)openEditor(r)},regions:function(){return ereg},focus:function(){return foc},source:function(){return esrc},dirty:function(){return esrc!==ED.src},commit:function(){commitEditor()}};
`;function vd(t){let e=0,n=r=>{switch(r.t){case"a":case"btn":case"in":case"vid":case"car":r.fo=e,e+=1;return;case"tabs":r.fo=e,e+=r.tabs.length;for(let i of r.tabs)for(let a of i.c)n(a);return;case"acc":r.fo=e;for(let i of r.items){e+=1;for(let a of i.c)n(a)}return;case"modal":r.fo=e,e+=1;for(let i of r.c)n(i);r.cfo=e,e+=1;return;case"box":case"form":for(let i of r.c)n(i);return;case"plugin":for(let i of r.ops)n(i);for(let i of r.c)n(i);return;default:return}};for(let r of t)n(r)}function xd(t){let e=0,n=r=>{if(!r||typeof r!="object")return;if(Array.isArray(r)){for(let a of r)n(a);return}let i=r;i.t==="form"&&(i.fid=e,e+=1);for(let a of Object.values(i))n(a)};n(t)}function kd(t,e,n,r,i){let a=r===void 0?void 0:{source:r,spans:[]},s=dd(t),o=Zn(t.page?yt(t.page):[]),l=t.page?Nt(t.page):[],c=od(t,i),d=(t.page?.body?.children??[]).map(p=>vt(p,!1,e,a,s,o,l,c));if(n){let p;for(let u=d.length-1;u>=0;u-=1){let f=d[u];if(f.t==="box"&&f.k==="footer"&&f.st?.bg){p={bg:f.st.bg,...f.st.fg?{fg:f.st.fg}:{},pt:18,pb:18};break}}d.push({t:"box",k:"footer",...p?{st:p}:{},c:[{t:"a",href:ht,x:n}]})}return xd(d),vd(d),{scene:d,spans:a?.spans??[]}}function os(t){let e=[],n=r=>{switch(r.t){case"h":case"p":case"li":case"a":case"btn":e.push(r.x);return;case"code":r.title&&e.push(r.title),e.push(r.x);return;case"table":for(let i of r.rows)e.push(...i);return;case"img":e.push(r.alt);return;case"in":if(e.push(r.name),r.type==="SELECT"){r.ph&&e.push(r.ph);for(let i of r.opts??[])e.push(i)}return;case"vid":e.push("Video");return;case"car":for(let i of r.slides){e.push(i.alt);let a=[i.nm,i.rs,i.dt,i.tg].filter(Boolean);a.length>0?e.push(...a):i.cap&&e.push(i.cap)}return;case"quote":e.push(r.x),r.attr&&e.push(r.attr);return;case"form":r.title&&e.push(r.title);for(let i of r.c)n(i);return;case"data":r.view==="call"||r.view==="pay"?e.push(r.tail):e.push(r.title,r.note,...r.labels,r.tail);return;case"box":r.st?.img&&e.push(r.st.bgalt??"");for(let i of r.c)n(i);return;case"tabs":for(let i of r.tabs)e.push(i.label);for(let i of r.tabs)for(let a of i.c)n(a);return;case"acc":for(let i of r.items){e.push(i.title);for(let a of i.c)n(a)}return;case"modal":e.push(r.title);for(let i of r.c)n(i);e.push(r.close);return;case"dyn":e.push(r.fb);return;case"plugin":for(let i of r.ops)n(i);for(let i of r.c)n(i);return;case"spacer":return}};e.push("Skip to content");for(let r of t)n(r);return e}function ls(t,e){let n={heading:!1,link:!1,button:!1,darkButton:!1,code:!1,headerBand:e.hdrBg!=="",footerBand:(e.ftrBg??"")!=="",sidebar:!1},r=i=>{switch(i.t){case"h":n.heading=!0;return;case"a":n.link=!0;return;case"btn":n.button=!0,i.dark&&(n.darkButton=!0);return;case"code":n.code=!0;return;case"form":n.heading=!0;for(let a of i.c)r(a);return;case"data":n.heading=!0,i.view==="form"&&(n.button=!0);return;case"box":i.k==="sidebar"&&(n.sidebar=!0);for(let a of i.c)r(a);return;case"tabs":n.button=!0;for(let a of i.tabs)for(let s of a.c)r(s);return;case"acc":n.button=!0;for(let a of i.items)for(let s of a.c)r(s);return;case"modal":n.heading=!0,n.button=!0;for(let a of i.c)r(a);return;case"dyn":n.heading=!0;return;case"plugin":for(let a of i.ops)r(a);for(let a of i.c)r(a);return;default:return}};for(let i of t)r(i);return n}function cs(t){let e=[],n=r=>{switch(r.t){case"img":case"vid":e.push(r.src);return;case"car":for(let i of r.slides)e.push(i.src);return;case"box":r.st?.img&&e.push(r.st.img);for(let i of r.c)n(i);return;case"form":for(let i of r.c)n(i);return;case"tabs":for(let i of r.tabs)for(let a of i.c)n(a);return;case"acc":for(let i of r.items)for(let a of i.c)n(a);return;case"modal":for(let i of r.c)n(i);return;case"plugin":for(let i of r.ops)n(i);for(let i of r.c)n(i);return;default:return}};for(let r of t)n(r);return e}function Sd(t,e,n={}){let r=t.page,i=r?.head?.props??[],a=A(i,"TITLE")??r?.name??"Kelik Website",s=A(i,"DESCRIPTION"),o=A(i,"AUTHOR"),l=ad(A(i,"LANGUAGE")),{scene:c,spans:d}=kd(t,e,n.badgeText,n.edit?.source,n.assets),p=hd(t),u={"@context":"https://schema.org","@type":"WebPage",name:a};s&&(u.description=s),o&&(u.author={"@type":"Person",name:o});let f=JSON.stringify(u).replace(/</g,"\\u003c"),h=hi(c),b=h?`${a}: ${h}`:s?`${a}: ${s}`:a,m=md(c),y=`<!DOCTYPE html><html lang="${l}"><head>`;y+='<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">',y+=`<title>${P(a)}</title>`,s&&(y+=`<meta name="description" content="${E(s)}">`),o&&(y+=`<meta name="author" content="${E(o)}">`),y+=li(t,a,s),y+=dn(n.proofJson??""),y+=cn(n.proofJson??""),y+=`<script type="application/ld+json">${f}<\/script>`;let x=rr(t);x&&(y+=ci(x));let g=ir(t);g&&(y+=`<script type="application/ld+json">${g.json}<\/script>`);let T=Ji(t),L=Hr(T),C=Kr(T),O="";C&&(O+=`<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="${E(C)}">`);for(let j of Gr(T))O+=`<link rel="preload" href="${E(et(j))}" as="font" type="font/woff2" crossorigin>`;y+=O;let $=Na(c,p,T.length>0),H=$.data?ri+`.kelik-data-panel{position:absolute;z-index:1;overflow:auto;box-sizing:border-box;margin:0;color:${p.fg};background:${p.bg}}#zo{z-index:2}body.kelik-reader .kelik-data-panel{display:none}.kd-signin{color:${p.fg}}`:"";y+=`<style>${L}${n.edit?Ia($.callbar,p.bg)+Da+H:Ia($.callbar,p.bg)+H}</style>`,y+=`<noscript><style>${n.edit?Ra+"#kelik-editbar{display:none}":Ra}</style></noscript>`,y+="</head><body>",y+='<a class="k-skip" href="#kelik-text">Skip to content</a>',y+=Pa,n.edit&&(y+=$a),y+=`<canvas id="z" role="application" aria-label="${E(b)}" aria-describedby="kelik-text" tabindex="0"></canvas>`,($.sticky||$.callbar||$.modal)&&(y+='<canvas id="zo" aria-hidden="true"></canvas>'),($.copy||$.share)&&(y+='<p id="kelik-live" role="status" aria-live="polite" class="kelik-live"></p>');let R=`<div class="kelik-mirror" id="kelik-text" tabindex="-1">${m}</div>`;y+=R;let G=Qi(c),ee=Qi(p),F=Na(c,p,T.length>0),oe=Oa(F,!!n.edit),X="";n.edit?(X=Qi({file:n.edit.file??"page.kelik",src:n.edit.source,spans:d}),y+=`<script>var S=${G};var T=${ee};var ED=${X};${oe}${rs}${Ba}<\/script>`):y+=`<script>var S=${G};var T=${ee};${oe}${rs}<\/script>`;let S=r?Ot(r):null,D=S?Qn(S)+(S.tables.some(j=>(j.backend??"github")==="github")?`<script>${ii()}<\/script>`:"")+(S.tables.some(j=>j.backend==="supabase")||S.payments.length>0?`<script>${si()}<\/script>`:"")+(S.tables.some(j=>j.backend==="mysql"||j.backend==="postgres")?`<script>${ai()}<\/script>`:""):"";S&&(y+=D),y+="</body></html>";let U={runtime:be(oe),scene:be(G),theme:be(ee),mirror:be(R),reader:be(rs)+be(Fa)+be(Pa)};return S&&(U.data=be(D)+be(H)),T.length>0&&(U.fonts=be(O)+be(L)),n.edit&&(U["edit-runtime"]=be(Ba)+be(Da)+be($a)+be(`var ED=${X};`)+Math.max(0,be(oe)-be(Oa(F,!1)))),{doc:y,scene:c,theme:p,mirror:m,parts:U,spans:d}}function Ka(t,e,n,r,i,a){let s=[],o=ln(t);return{...Ir({target:"canvas",budgetBytes:n!==void 0?n:an(t),requestBudgetLimit:a!==void 0?a:on(t),budgetRelaxed:o.bytes,requestBudgetRelaxed:o.requests,badge:kr(t),build:(c,d)=>{let p=Sd(t,e,{badgeText:c,proofJson:d,edit:r,assets:i});return s=p.spans,{doc:p.doc,visibleTokens:os(p.scene),mirrorTokens:At(p.mirror),contrast:Er(p.theme,ls(p.scene,p.theme)),tapTargets:Nr(p.scene,p.theme.base),a11yFragment:p.mirror,resourceUrls:[...cs(p.scene),...Ft(p.mirror)],parts:p.parts,data:t.page&&(t.page.data.length>0||t.page.payments.length>0)?ni(yt(t.page),{actions:hn(t.page),payments:Nt(t.page),functions:mn(t.page),triggers:gn(t.page),schedules:bn(t.page),apis:yn(t.page)}):void 0,forms:oi(t),integrations:di(t),interactions:Mr(_e(t)),effects:Dr(Ct(t)),assets:i?Zi(t,i):void 0}}}),spans:s}}var Ha="function kpgB64(bytes){var bin='';for(var i=0;i<bytes.length;i+=32768){bin+=String.fromCharCode.apply(null,bytes.subarray(i,i+32768))}return btoa(bin).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/,'')}function kpgUnb64(text){if(!/^[A-Za-z0-9_-]+$/.test(text))return null;var padded=text.replace(/-/g,'+').replace(/_/g,'/');while(padded.length%4)padded+='=';try{var bin=atob(padded);var bytes=new Uint8Array(bin.length);for(var i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);return bytes}catch(e){return null}}function kpgPipe(bytes,stream){var w=stream.writable.getWriter();w.write(bytes).catch(function(){});w.close().catch(function(){});var chunks=[];var r=stream.readable.getReader();function next(){return r.read().then(function(res){if(res.done){var total=0;chunks.forEach(function(c){total+=c.length});var out=new Uint8Array(total);var off=0;chunks.forEach(function(c){out.set(c,off);off+=c.length});return out}if(res.value)chunks.push(res.value);return next()})}return next()}function kpgHasCompression(){return typeof CompressionStream!=='undefined'&&typeof DecompressionStream!=='undefined'}function kpgEncode(source){var bytes=new TextEncoder().encode(source);if(kpgHasCompression()){return kpgPipe(bytes,new CompressionStream('deflate')).then(function(deflated){return 'k1.'+kpgB64(deflated)},function(){return 'k0.'+kpgB64(bytes)})}return Promise.resolve('k0.'+kpgB64(bytes))}function kpgDecode(hash){var payload=hash.charAt(0)==='#'?hash.slice(1):hash;var done=function(bytes){if(!bytes||bytes.length===0||bytes.length>262144)return null;try{var text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);return text.length>0?text:null}catch(e){return null}};if(payload.indexOf('k1.')===0){var enc=kpgUnb64(payload.slice(3));if(!enc||!kpgHasCompression())return Promise.resolve(null);return kpgPipe(enc,new DecompressionStream('deflate')).then(done,function(){return null})}if(payload.indexOf('k0.')===0){return Promise.resolve(done(kpgUnb64(payload.slice(3))))}return Promise.resolve(null)}";function Ed(t){return t.some(e=>e.name.toUpperCase()==="ACTION"&&typeof e.value=="string"&&e.value.trim()!=="")}var wd=`document.addEventListener('click',function(e){var t=e.target;var el=t&&t.closest?t.closest('[data-kelik-action]'):null;if(!el)return;if(el.getAttribute('data-kelik-action')==='OPEN_CONTACT'){var f=document.querySelector('.kelik-form');if(f){f.scrollIntoView({behavior:'smooth'});var i=f.querySelector('input:not([type="hidden"]):not(.kelik-honey)');if(i)i.focus()}else{location.assign('mailto:info@zee-developers.co.uk')}}});`,Td="document.querySelectorAll('[data-car]').forEach(function(car){var track=car.querySelector('.car-track');var slides=track.children;var dots=car.querySelectorAll('.car-dot');var paused=false;function page(){return track.clientWidth}function go(i){var s=slides[Math.max(0,Math.min(i,slides.length-1))];if(s)track.scrollTo({left:s.offsetLeft-track.offsetLeft,behavior:'smooth'})}function current(){var best=0,bd=1e9;for(var i=0;i<slides.length;i++){var d=Math.abs(slides[i].offsetLeft-track.offsetLeft-track.scrollLeft);if(d<bd){bd=d;best=i}}return best}function sync(){var c=current();dots.forEach(function(d,i){d.classList.toggle('active',i===c)})}car.querySelector('.car-prev').addEventListener('click',function(){track.scrollBy({left:-page(),behavior:'smooth'})});car.querySelector('.car-next').addEventListener('click',function(){track.scrollBy({left:page(),behavior:'smooth'})});dots.forEach(function(d){d.addEventListener('click',function(){go(parseInt(d.getAttribute('data-i'),10)||0)})});track.addEventListener('scroll',function(){sync()},{passive:true});car.addEventListener('pointerenter',function(){paused=true});car.addEventListener('pointerleave',function(){paused=false});car.addEventListener('focusin',function(){paused=true});car.addEventListener('focusout',function(){paused=false});car.addEventListener('keydown',function(e){if(e.key==='ArrowRight'){e.preventDefault();track.scrollBy({left:page(),behavior:'smooth'})}else if(e.key==='ArrowLeft'){e.preventDefault();track.scrollBy({left:-page(),behavior:'smooth'})}});setInterval(function(){if(paused||slides.length<2)return;var c=current();if(track.scrollLeft+track.clientWidth>=track.scrollWidth-4){go(0)}else{go(c+1)}},5000)});",Ld="document.querySelectorAll('[data-kelik-playground]').forEach(function(pg,pgIndex){"+Ha+`var src=pg.querySelector('.k-pg-src');var out=pg.querySelector('.k-pg-out');var status=pg.querySelector('.k-pg-status');var diags=pg.querySelector('.k-pg-diags');var target=pg.querySelector('.k-pg-target');var shareBtn=pg.querySelector('.k-pg-share');var presets=[];try{presets=JSON.parse(pg.querySelector('.k-pg-data').textContent)}catch(e){}var timer=null;function esc(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')}function run(){var K=window.Kelik;if(!K||!K.compile){status.textContent='Compiler bundle did not load \u2014 check the COMPILER URL.';return}var t0=performance.now();var r;try{r=K.compile(src.value,{target:target.value})}catch(e){status.textContent='Compiler error: '+e.message;return}var ms=Math.max(1,Math.round(performance.now()-t0));var errs=(r.diagnostics||[]).filter(function(d){return d.severity==='error'});var warns=(r.diagnostics||[]).filter(function(d){return d.severity==='warning'});if(r.html){out.srcdoc=r.html;var p=r.proof;status.textContent='Compiled in '+ms+'ms \xB7 '+r.bytes.toLocaleString('en-GB')+' bytes'+(p?' \xB7 proof '+(p.mirrorOk?'PASS':'check mirror')+' \xB7 gzip '+p.gzip.toLocaleString('en-GB')+' B (measured in-browser)':'')}else{status.textContent='Not compiled \u2014 '+errs.length+' error(s) to fix.'}var html='';(r.diagnostics||[]).forEach(function(d){html+='<div class="k-pg-diag '+(d.severity==='error'?'err':'warn')+'"><b>'+esc(d.code)+'</b> '+esc(d.message)+(d.fix&&d.fix.description?' <span class="k-pg-fix">Fix: '+esc(d.fix.description)+'</span>':'')+'</div>'});diags.innerHTML=html||'<div class="k-pg-diag ok">No diagnostics \u2014 clean compile.</div>'}function queue(){clearTimeout(timer);timer=setTimeout(run,250)}src.addEventListener('input',queue);target.addEventListener('change',run);function clearHash(){try{history.replaceState(null,'',location.pathname+location.search)}catch(e){}}pg.querySelectorAll('[data-pg-preset]').forEach(function(b){b.addEventListener('click',function(){var i=parseInt(b.getAttribute('data-pg-preset'),10)||0;pg.querySelectorAll('[data-pg-preset]').forEach(function(x){x.setAttribute('aria-pressed','false')});b.setAttribute('aria-pressed','true');if(presets[i]){src.value=presets[i].code;clearHash();run()}})});pg.querySelector('.k-pg-download').addEventListener('click',function(){var a=document.createElement('a');a.href=URL.createObjectURL(new Blob([src.value],{type:'text/plain'}));a.download='page.kelik';a.click();setTimeout(function(){URL.revokeObjectURL(a.href)},2000)});function copyLink(url){function fallback(){var ta=document.createElement('textarea');ta.value=url;ta.setAttribute('readonly','');ta.style.position='absolute';ta.style.left='-9999px';document.body.appendChild(ta);ta.select();var ok=false;try{ok=document.execCommand('copy')}catch(e){}document.body.removeChild(ta);status.textContent=ok?'Share link copied \u2014 anyone opening it sees this exact source.':'Copy this share link: '+url}if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(url).then(function(){status.textContent='Share link copied \u2014 anyone opening it sees this exact source.'},fallback)}else{fallback()}}if(shareBtn){shareBtn.addEventListener('click',function(){kpgEncode(src.value).then(function(payload){var url=location.href.split('#')[0]+'#'+payload;try{history.replaceState(null,'',url)}catch(e){}copyLink(url)},function(){status.textContent='Could not build a share link for this source.'})})}function start(){if(window.Kelik&&window.Kelik.compile){run()}else{var tries=0;var iv=setInterval(function(){tries++;if(window.Kelik&&window.Kelik.compile){clearInterval(iv);run()}else if(tries>40){clearInterval(iv);run()}},150)}}if(pgIndex===0&&location.hash){kpgDecode(location.hash).then(function(shared){if(shared){src.value=shared;pg.querySelectorAll('[data-pg-preset]').forEach(function(x){x.setAttribute('aria-pressed','false')})}start()},function(){start()})}else{start()}});`;function Ga(t){let e=t.page?.body?.children??[],n=!1,r=!1,i=!1,a=!1;se(e,u=>{u.kind==="Button"&&Ed(u.props)&&(n=!0),u.kind==="Container"&&u.tag==="CAROUSEL"&&(r=!0),u.kind==="Form"&&(i=!0),u.kind==="Playground"&&(a=!0)});let s=t.page?Ot(t.page):null,o=(s?.tables??[]).some(u=>(u.backend??"github")==="github"),l=(s?.tables??[]).some(u=>u.backend==="supabase")||(s?.payments.length??0)>0,c=(s?.tables??[]).some(u=>u.backend==="mysql"||u.backend==="postgres"),d=ca(_e(t)),p=ua(Ct(t));return(n?wd:"")+(i?la(t)?oa:aa:"")+(r?Td:"")+(o?ii():"")+(l?si():"")+(c?ai():"")+(a?Ld:"")+d+p}function qa(t,e="html",n,r,i={}){if(e==="html"){let s=Ea(t,ba(t),Ga(t),n,r,i.assets,i.requestBudget);return{html:s.doc,bytes:s.proof.bytes,proof:s.proof,parts:s.parts,proofBytes:s.proofBytes,editSpans:[]}}let a=Ka(t,n,r,i.edit,i.assets,i.requestBudget);return{html:a.doc,bytes:a.proof.bytes,proof:a.proof,parts:a.parts,proofBytes:a.proofBytes,editSpans:a.spans}}var ja={"explain.title":"Explain: {file}","explain.pageSummary":"Page summary","explain.structure":"Structure","explain.outline":"Heading outline","explain.forms":"Forms","explain.data":"Data (GitHub database)","explain.links":"Links","explain.style":"Style","explain.interactions":"Interactions","explain.accessibility":"Accessibility report","explain.checks":"Accessibility & SEO checks","explain.suggestions":"Suggestions","explain.diagnostics":"Diagnostics","explain.noSuggestions":"No suggestions \u2014 this page passes all checks.","explain.noDiagnostics":"No errors or warnings.","explain.noForms":"This page has no forms.","explain.noLinks":"This page has no links.","explain.noHeadings":"This page has no headings.","explain.noDescription":"no description \u2014 add one for Google","explain.whatToDo":"What to do"};var Wa={"explain.pageSummary":"\u0635\u0641\u062D\u06D2 \u06A9\u0627 \u062E\u0644\u0627\u0635\u06C1","explain.structure":"\u0633\u0627\u062E\u062A","explain.outline":"\u0633\u0631\u062E\u06CC\u0648\u06BA \u06A9\u0627 \u062E\u0627\u06A9\u06C1","explain.forms":"\u0641\u0627\u0631\u0645","explain.links":"\u0644\u0646\u06A9\u0633","explain.style":"\u0627\u0633\u0679\u0627\u0626\u0644","explain.interactions":"\u062A\u0639\u0627\u0645\u0644\u0627\u062A","explain.accessibility":"\u0631\u0633\u0627\u0626\u06CC \u06A9\u06CC \u0631\u067E\u0648\u0631\u0679","explain.checks":"\u0631\u0633\u0627\u0626\u06CC \u0627\u0648\u0631 SEO \u062C\u0627\u0646\u0686","explain.suggestions":"\u062A\u062C\u0627\u0648\u06CC\u0632","explain.diagnostics":"\u062A\u0634\u062E\u06CC\u0635","explain.noSuggestions":"\u06A9\u0648\u0626\u06CC \u062A\u062C\u0648\u06CC\u0632 \u0646\u06C1\u06CC\u06BA \u2014 \u06CC\u06C1 \u0635\u0641\u062D\u06C1 \u062A\u0645\u0627\u0645 \u062C\u0627\u0646\u0686 \u067E\u0627\u0633 \u06A9\u0631\u062A\u0627 \u06C1\u06D2\u06D4","explain.whatToDo":"\u06A9\u06CC\u0627 \u06A9\u0631\u0646\u0627 \u06C1\u06D2",KL2002:"\u0628\u0644\u0627\u06A9 \u0628\u0646\u062F \u0646\u06C1\u06CC\u06BA \u06C1\u0648\u0627: \u0641\u0627\u0626\u0644 \u06A9\u06D2 \u0627\u062E\u062A\u062A\u0627\u0645 \u067E\u0631 \u0627\u06CC\u06A9 \u0628\u0644\u0627\u06A9 \u06A9\u06BE\u0644\u0627 \u0631\u06C1 \u06AF\u06CC\u0627 \u06C1\u06D2\u06D4 \u06C1\u0631 \u06A9\u06BE\u0644\u06D2 \u0628\u0644\u0627\u06A9 \u06A9\u06D2 \u0644\u06CC\u06D2 END \u0634\u0627\u0645\u0644 \u06A9\u0631\u06CC\u06BA\u06D4 ({message})",KL3002:"\u0636\u0631\u0648\u0631\u06CC \u067E\u0631\u0627\u067E\u0631\u0679\u06CC \u063A\u0627\u0626\u0628 \u06C1\u06D2: \u0628\u0644\u0627\u06A9 \u0645\u06CC\u06BA \u0645\u0637\u0644\u0648\u0628\u06C1 \u067E\u0631\u0627\u067E\u0631\u0679\u06CC \u0634\u0627\u0645\u0644 \u06A9\u0631\u06CC\u06BA\u06D4 ({message})",KL3022:"\u0628\u062C\u0679 \u0633\u06D2 \u062A\u062C\u0627\u0648\u0632: \u0635\u0641\u062D\u06C1 \u0645\u0642\u0631\u0631\u06C1 \u0648\u0632\u0646 \u06A9\u06CC \u062D\u062F \u0633\u06D2 \u0628\u0691\u0627 \u06C1\u06D2\u06D4 \u0645\u0648\u0627\u062F \u06A9\u0645 \u06A9\u0631\u06CC\u06BA \u06CC\u0627 BUDGET \u0628\u0691\u06BE\u0627\u0626\u06CC\u06BA\u06D4 ({message})",KL3009:"TITLE \u063A\u0627\u0626\u0628 \u06C1\u06D2: HEAD \u0645\u06CC\u06BA \u0635\u0641\u062D\u06D2 \u06A9\u0627 \u0639\u0646\u0648\u0627\u0646 \u0634\u0627\u0645\u0644 \u06A9\u0631\u06CC\u06BA\u06D4 ({message})",KL3014:"IMAGE \u0645\u06CC\u06BA ALT \u0645\u062A\u0646 \u063A\u0627\u0626\u0628 \u06C1\u06D2: \u0631\u0633\u0627\u0626\u06CC \u06A9\u06D2 \u0644\u06CC\u06D2 ALT \u0634\u0627\u0645\u0644 \u06A9\u0631\u06CC\u06BA\u06D4 ({message})",KL1001:"\u0633\u0679\u0631\u0646\u06AF \u0628\u0646\u062F \u0646\u06C1\u06CC\u06BA \u06C1\u0648\u0626\u06CC: \u0633\u0637\u0631 \u06A9\u06D2 \u0627\u062E\u062A\u062A\u0627\u0645 \u0633\u06D2 \u067E\u06C1\u0644\u06D2 \u0627\u062E\u062A\u062A\u0627\u0645\u06CC \u06A9\u0648\u0679 \u0634\u0627\u0645\u0644 \u06A9\u0631\u06CC\u06BA\u06D4 ({message})"};var Ad=["en","ur"],Ya="en",Cd={...ja,...Object.fromEntries(wi.map(t=>[t.code,t.meaning]))},Nd={en:Cd,ur:Wa};function _a(t){return Ad.includes(t)}function Od(t,e){return t.replace(/\{(\w+)\}/g,(n,r)=>e[r]===void 0?"":String(e[r]))}function Id(t,e){if(e===Ya||!_a(e))return t;let r=Nd[e][t.code];return r===void 0?{...t,lang:e,fallback:!0}:{...t,message:Od(r,{message:t.message,code:t.code}),lang:e,fallback:!1}}function Va(t,e){return e===Ya||!_a(e)?t:t.map(n=>Id(n,e))}var za=16,Xa=16;function Ja(t){return JSON.parse(JSON.stringify(t))}function Za(t,e){let n=null,r=1/0;for(let i of e){let a=t.toLowerCase(),s=i.toLowerCase(),o=a.length+1,l=s.length+1,c=Array.from({length:o},(p,u)=>Array.from({length:l},(f,h)=>u===0?h:h===0?u:0));for(let p=1;p<o;p++)for(let u=1;u<l;u++)c[p][u]=Math.min(c[p-1][u]+1,c[p][u-1]+1,c[p-1][u-1]+(a[p-1]===s[u-1]?0:1));let d=c[a.length][s.length];d<r&&(r=d,n=i)}return r<=Math.max(2,Math.floor(t.length/3))?n:null}function Tn(t,e,n,r,i,a){let s=[];for(let o of t){if(o.kind==="Use"){s.push(...Rd(o,e,n,r,i,a));continue}if(o.kind==="Container"||o.kind==="Form"||o.kind==="Plugin"||o.kind==="Modal")o.children=Tn(o.children,e,n,r,i,a);else if(o.kind==="Tabs")for(let l of o.tabs)l.children=Tn(l.children,e,n,r,i,a);else if(o.kind==="Accordion")for(let l of o.items)l.children=Tn(l.children,e,n,r,i,a);s.push(o)}return s}function Rd(t,e,n,r,i,a){let s=e.get(t.component);if(s===void 0){let f=Za(t.component,[...e.keys()]),h=Q("KL3070",f?`Unknown component "${t.component}" in USE: did you mean "${f}"? Components are declared with COMPONENT "${f}" \u2026 END COMPONENT`:`Unknown component "${t.component}" in USE: no COMPONENT "${t.component}" is declared on this page or installed in the project (install one with kelik add, or declare COMPONENT "${t.component}" \u2026 END COMPONENT)`,t.nameSpan??t.span);return f&&t.nameSpan&&(h.fix={description:`Use "${f}" instead`,edits:[{line:t.nameSpan.line,column:t.nameSpan.column,endLine:t.nameSpan.endLine,endColumn:t.nameSpan.endColumn,newText:`"${f}"`}]}),i.push(h),[]}if(a.includes(t.component)||a.length>=Xa)return i.push(Q("KL3072",`Component expansion cycle or nesting deeper than ${Xa}: ${[...a,t.component].join(" \u2192 ")} \u2014 a component cannot (indirectly) USE itself`,t.nameSpan??t.span)),[];let o=new Map(s.props.map(f=>[f.name.toLowerCase(),f])),l=new Map;for(let f of s.props)f.defaultValue!==null&&l.set(f.name.toLowerCase(),f.defaultValue);for(let f of t.values){let h=f.name.toLowerCase();if(!o.has(h)){let b=Za(h,[...o.keys()]),m=Q("KL3071",b?`USE "${t.component}" sets unknown prop "${f.name}": did you mean "${b}"? Declared props: ${[...o.keys()].join(", ")||"(none)"}`:`USE "${t.component}" sets unknown prop "${f.name}": COMPONENT "${t.component}" declares ${[...o.keys()].join(", ")||"no props"}`,f.span);b&&(m.fix={description:`Rename prop to "${b}"`,edits:[{line:f.span.line,column:f.span.column,endLine:f.span.line,endColumn:f.span.column+f.name.length,newText:b}]}),i.push(m);continue}l.set(h,typeof f.value=="boolean"?f.value?"TRUE":"FALSE":f.value)}for(let f of s.props)f.required&&!l.has(f.name.toLowerCase())&&i.push(Q("KL3071",`USE "${t.component}" is missing required prop "${f.name}": add a line \`${f.name} "\u2026"\` inside the USE block`,t.nameSpan??t.span));let c=Ja(s.body);c=ur(c,n,r,i,[],void 0),Pd(c,l,s,t,i);let d={slots:0},p=Tn(Ja(t.children),e,n,r,i,a),u=mi(c,p,d);return d.slots>1&&i.push(Q("KL3072",`COMPONENT "${s.name}" has ${d.slots} SLOTs: exactly one SLOT is allowed (the first was used)`,s.nameSpan??s.span)),d.slots===0&&t.children.length>0&&i.push(Q("KL3072",`USE "${t.component}" provides slot content but COMPONENT "${s.name}" has no SLOT to receive it: add SLOT "content" to the component template or remove the children`,t.nameSpan??t.span)),Tn(u,e,n,r,i,[...a,t.component])}function Pd(t,e,n,r,i){let a=(l,c)=>l.replace(/\{\{\s*([A-Za-z][A-Za-z0-9_-]*)\s*\}\}/g,(d,p)=>{let u=p.toLowerCase(),f=e.get(u);return f===void 0?(i.push(Q("KL3071",`COMPONENT "${n.name}" uses placeholder {{${p}}} but no PROP "${p}" is declared (declared: ${n.props.map(h=>h.name).join(", ")||"none"})`,c)),d):f}),s=l=>{for(let c of l??[])typeof c.value=="string"&&(c.value=a(c.value,c.valueSpan??c.span))};se(t,l=>{switch(l.kind){case"Leaf":l.text=a(l.text,l.textSpan??l.span);for(let c of l.accents??[])c.text=a(c.text,c.span);s(l.props);break;case"Container":case"Plugin":case"Modal":s(l.props);break;case"Form":l.title!==null&&(l.title=a(l.title,l.span)),s(l.props);break;case"DataTable":case"DataForm":case"DataStats":case"Call":case"PayButton":case"Tabs":case"Accordion":case"Countdown":case"OpenHours":s(l.props);break;case"Use":s(l.values);break;default:"props"in l&&s(l.props),"text"in l&&typeof l.text=="string"&&(l.text=a(l.text,l.textSpan??l.span));break}});let o=l=>{for(let c of l)if(c.kind==="Tabs")for(let d of c.tabs)d.label=a(d.label,d.labelSpan??d.span),o(d.children);else if(c.kind==="Accordion")for(let d of c.items)d.title=a(d.title,d.titleSpan??d.span),o(d.children);else(c.kind==="Container"||c.kind==="Form"||c.kind==="Plugin"||c.kind==="Modal"||c.kind==="Use")&&o(c.children)};o(t)}function mi(t,e,n){let r=[];for(let i of t){if(i.kind==="Slot"){n.slots+=1,n.slots===1&&r.push(...e);continue}if(i.kind==="Container"||i.kind==="Form"||i.kind==="Plugin"||i.kind==="Modal")i.children=mi(i.children,e,n);else if(i.kind==="Tabs")for(let a of i.tabs)a.children=mi(a.children,e,n);else if(i.kind==="Accordion")for(let a of i.items)a.children=mi(a.children,e,n);r.push(i)}return r}function Ce(t,e){t&&t.file===void 0&&(t.file=e)}function tt(t,e){for(let n of t??[])Ce(n.span,e),Ce(n.valueSpan,e)}function wn(t,e){switch(Ce(t.span,e),t.kind){case"Leaf":Ce(t.textSpan,e);for(let n of t.accents??[])Ce(n.span,e);return;case"Container":tt(t.props,e);for(let n of t.children)wn(n,e);return;case"Form":tt(t.props,e);for(let n of t.children)wn(n,e);return;case"Plugin":tt(t.props,e);for(let n of t.children)wn(n,e);return;case"Include":Ce(t.pathSpan,e);return;case"DataTable":case"DataForm":case"DataStats":tt(t.props,e);return;case"Use":Ce(t.nameSpan,e),tt(t.values,e);for(let n of t.children)wn(n,e);return;case"Slot":case"Pages":return;default:tt(t.props,e),"textSpan"in t&&Ce(t.textSpan,e);return}}function Dd(t,e){t&&(Ce(t.span,e),tt(t.props,e))}function $d(t,e){if(t){Ce(t.span,e),tt(t.props,e);for(let n of t.rules)Ce(n.span,e),tt(n.props,e)}}function Bd(t,e){if(t){Ce(t.span,e);for(let n of t.classes){Ce(n.span,e),Ce(n.nameSpan,e),tt(n.props,e);for(let r of Object.values(n.variants))r&&(Ce(r.span,e),tt(r.props,e))}}}function ur(t,e,n,r,i,a){let s=[];for(let o of t){if(o.kind==="Include"){s.push(...Ud(o,e,n,r,i,a));continue}(o.kind==="Container"||o.kind==="Form"||o.kind==="Plugin")&&(o.children=ur(o.children,e,n,r,i,a)),s.push(o)}return s}function Ud(t,e,n,r,i,a){if(t.path.trim()==="")return r.push(Q("KL3038",'INCLUDE needs a partial path, e.g. INCLUDE "partials/header.kelik"',t.span)),[];if(i.length>=za)return r.push(Q("KL3038",`INCLUDE nesting deeper than ${za} levels at "${t.path}" \u2014 this usually means a partial includes itself`,t.span)),[];let s=e.resolveInclude?.(t.path,a)??null;if(s===null)return r.push(Q("KL3038",e.resolveInclude?`INCLUDE "${t.path}" could not be resolved: the partial file was not found`:`INCLUDE "${t.path}" cannot be resolved here: this compile has no file resolver (compile through the CLI or a project build)`,t.pathSpan??t.span)),[];if(i.includes(s.file))return r.push(Q("KL3038",`INCLUDE cycle: "${t.path}" (${s.file}) is already being included (${[...i,s.file].join(" \u2192 ")})`,t.pathSpan??t.span)),[];let o=ys(s.source,n);for(let l of o.diagnostics)l.span.file===void 0&&(l.span.file=s.file),r.push(l);for(let l of o.children)wn(l,s.file);return ur(o.children,e,n,r,[...i,s.file],s.file)}function ds(t,e){let n=[...t];for(let r of e){let i=n.findIndex(a=>a.name===r.name);i>=0?n[i]=r:n.push(r)}return n}function Md(t,e){return t===null?e:e===null?t:{kind:"Head",props:ds(t.props,e.props),span:e.span}}function Fd(t,e){if(t===null)return e;if(e===null)return t;let n=t.rules.map(r=>({...r,props:[...r.props]}));for(let r of e.rules){let i=n.find(a=>a.selector.toUpperCase()===r.selector.toUpperCase());i?i.props=ds(i.props,r.props):n.push(r)}return{kind:"Style",props:ds(t.props,e.props),rules:n,span:e.span}}function eo(t,e){if(t===null)return e;if(e===null)return t;let n=new Set(e.classes.map(r=>r.name));return{kind:"Styles",classes:[...t.classes.filter(r=>!n.has(r.name)),...e.classes],span:e.span}}function Kd(t,e){if(t.length===0)return e;if(e.length===0)return t;let n=i=>{let a=w(i.props,"WEIGHT"),s=w(i.props,"STYLE");return`${i.family.toLowerCase()}|${a&&typeof a.value=="string"?a.value:"400"}|${s&&typeof s.value=="string"?s.value.toLowerCase():"normal"}`},r=new Set(e.map(n));return[...t.filter(i=>!r.has(n(i))),...e]}function to(t,e,n){let r=[];for(let i of t){if(i.kind==="Slot"){n.slots+=1,n.slots===1&&r.push(...e);continue}(i.kind==="Container"||i.kind==="Form"||i.kind==="Plugin")&&(i.children=to(i.children,e,n)),r.push(i)}return r}function Hd(t,e,n,r){if(t.layout===null)return null;let{name:i,span:a}=t.layout,s=e.resolveLayout?.(i)??null;if(s===null)return r.push(Q("KL3039",e.resolveLayout?`LAYOUT "${i}" could not be resolved: no layout file found (add it to kelik.json "layouts" or create layouts/${i}.kelik)`:`LAYOUT "${i}" cannot be resolved here: this compile has no layout resolver (compile through the CLI or a project build)`,a)),null;let o=bs(s.source,n);for(let f of o.diagnostics)f.span.file===void 0&&(f.span.file=s.file),r.push(f);let l=o.layout;if(l===null)return r.push(Q("KL3039",`Layout file ${s.file} does not contain a LAYOUT block`,a)),null;if(l.name!==null&&l.name!==i&&r.push(me("KL3039",`Layout file ${s.file} declares LAYOUT "${l.name}" but the page asked for "${i}"`,a)),Ce(l.span,s.file),Dd(l.head,s.file),$d(l.style,s.file),Bd(l.styles,s.file),l.body){Ce(l.body.span,s.file);for(let f of l.body.children)wn(f,s.file)}t.body===null&&r.push(Q("KL3012","Missing BODY block: a page using a LAYOUT still needs a BODY with its own content",t.span));let c=t.body?.children??[],d=l.body?ur(l.body.children,e,n,r,[s.file],s.file):[],p={slots:0},u=to(d,c,p);return p.slots===0?r.push(Q("KL3039",`Layout "${i}" has no SLOT: add SLOT "content" where the page content belongs`,a)):p.slots>1&&r.push(Q("KL3039",`Layout "${i}" has ${p.slots} SLOTs: exactly one SLOT "content" is allowed (the first was used)`,a)),t.head=Md(l.head,t.head),t.style=Fd(l.style,t.style),t.styles=eo(l.styles,t.styles),t.fonts=Kd(l.fonts,t.fonts),t.body={kind:"Body",children:u,span:t.body?.span??l.body?.span??a},s.file}function gi(t){let e=t.trim().toLowerCase();return e=e.replace(/^https?:\/\/[^/]+/i,""),e=e.replace(/[?#].*$/,""),e=e.replace(/^\//,"").replace(/\/$/,""),e===""||e==="index"||e==="index.html"?"index.html":(e.endsWith(".html")||(e=`${e}.html`),e)}function Gd(t,e,n,r){let i=[{name:"TEXT",value:t,span:r},{name:"URL",value:e,span:r}];return n&&i.push({name:"ACTIVE",value:!0,span:r}),{kind:"Link",props:i,text:null,span:r}}function no(t,e,n){let r=[];for(let i of t){if(i.kind==="Pages"){let a=e.pages??[];if(a.length===0){n.push(me("KL3039",'PAGES has no project page list to generate from: add a "pages" array to kelik.json',i.span));continue}let s=e.pagePath?gi(e.pagePath):null;for(let o of a)r.push(Gd(o.label,o.path,s!==null&&gi(o.path)===s,i.span));continue}(i.kind==="Container"||i.kind==="Form"||i.kind==="Plugin")&&(i.children=no(i.children,e,n)),r.push(i)}return r}function qd(t,e,n){if(e===null||n===void 0)return;let r=gi(n),i=(a,s)=>{for(let o of a){if(o.kind==="Link"&&s&&o.span.file===e){let l=w(o.props,"URL");if(l&&typeof l.value=="string"){let c=gi(l.value)===r,d=o.props.findIndex(p=>p.name==="ACTIVE");c?d>=0?o.props[d]={name:"ACTIVE",value:!0,span:l.span}:o.props.push({name:"ACTIVE",value:!0,span:l.span}):d>=0&&o.props.splice(d,1)}}(o.kind==="Container"||o.kind==="Form"||o.kind==="Plugin")&&i(o.children,s||o.kind==="Container"&&o.tag==="NAV")}};i(t,!1)}function jd(t){let e=[];if(t.head&&e.push(t.head.props),t.style){e.push(t.style.props);for(let n of t.style.rules)e.push(n.props)}if(t.styles)for(let n of t.styles.classes){e.push(n.props);for(let r of Object.values(n.variants))r&&e.push(r.props)}t.business&&e.push(t.business.props),t.account&&e.push(t.account.props);for(let n of t.data)e.push(n.props);return se(t.body?.children??[],n=>{(n.kind==="Container"||n.kind==="Form"||n.kind==="Plugin"||n.kind==="DataTable"||n.kind==="DataForm"||n.kind==="DataStats"||n.kind==="Image"||n.kind==="Link"||n.kind==="Button"||n.kind==="Input"||n.kind==="Video"||n.kind==="Slide")&&e.push(n.props??[])}),e}function Wd(t,e,n){let r=e.tokens;for(let i of jd(t))for(let a of i){if(a.token===void 0)continue;let s=r?.[a.token];if(s===void 0){let o=r?Object.keys(r).sort():[];n.push(Q("KL3040",o.length>0?`Unknown design token "${a.token}" for ${a.name}: known tokens are ${o.map(l=>`"${l}"`).join(", ")}`:`Design token "${a.token}" for ${a.name} cannot be resolved: no project tokens are defined (add a "tokens" object to kelik.json)`,a.valueSpan??a.span)),a.token=void 0;continue}a.value=s}}function Yd(t,e){e.web3formsKey&&se(t.body?.children??[],n=>{if(n.kind!=="Form")return;let r=n.props??[],i=w(r,"ACTION");!i||typeof i.value!="string"||i.value.trim().toLowerCase()==="web3forms"&&(w(r,"KEY")||(n.props=[...r,{name:"KEY",value:e.web3formsKey,span:i.span}]))})}var _d=new Set(["H1","H2","H3","P","TEXT","ITEM","CODE","CELL","HEADER","NAV","MAIN","SECTION","FOOTER","DIV","LIST","TABLE","SIDEBAR","ROW","COLUMNS","CAROUSEL","CALLBAR","IMAGE","LINK","BUTTON","INPUT","VIDEO","SLIDE","FORM","DATATABLE","DATAFORM","DATASTATS","INCLUDE","SLOT","PAGES","TABS","TAB","ACCORDION","MODAL","COUNTDOWN","OPENHOURS","CALL","PAYBUTTON","PLAYGROUND","PRESET","USE","FIELD"]);function Qa(t,e){let n=new Set;for(let r of t.props){let i=r.name.toLowerCase();/^[a-z][a-zA-Z0-9_]*$/.test(r.name)||e.push(Q("KL3071",`Invalid PROP name "${r.name}" in COMPONENT "${t.name}": prop names are identifiers (start lowercase, then letters, digits or _ \u2014 e.g. "plan1Price"; hyphens cannot be written in a USE line)`,r.nameSpan??r.span)),_d.has(r.name.toUpperCase())&&e.push(Q("KL3071",`PROP name "${r.name}" in COMPONENT "${t.name}" collides with the ${r.name.toUpperCase()} command: a USE line starting with "${r.name}" parses as slot content, so the prop could never be set \u2014 rename it (e.g. "${r.name}Text")`,r.nameSpan??r.span)),n.has(i)&&e.push(Q("KL3071",`Duplicate PROP "${r.name}" in COMPONENT "${t.name}": each prop may be declared once`,r.nameSpan??r.span)),n.add(i),r.required&&r.defaultValue!==null&&e.push(me("KL3071",`PROP "${r.name}" in COMPONENT "${t.name}" is REQUIRED but also has a default value: the default wins and REQUIRED has no effect \u2014 remove one`,r.span))}t.body.length===0&&e.push(Q("KL3070",`COMPONENT "${t.name}" has an empty template: add body commands after the PROP lines`,t.nameSpan??t.span))}function Vd(t,e,n=[]){let r=new Map,i=new Set;se(t.body?.children??[],s=>{s.kind==="Use"&&i.add(s.component)});for(let s of n){if(s.name.trim()===""){e.push(Q("KL3070",'COMPONENT needs a quoted name, e.g. COMPONENT "PriceCard"',s.span));continue}if(r.has(s.name)){e.push(Q("KL3070",`Duplicate installed COMPONENT "${s.name}": keeping the first declaration \u2014 remove one from the project's components`,s.nameSpan??s.span));continue}r.set(s.name,s),Qa(s,e)}let a=new Set;for(let s of t.components){if(s.name.trim()===""){e.push(Q("KL3070",'COMPONENT needs a quoted name, e.g. COMPONENT "PriceCard"',s.span));continue}if(a.has(s.name)){e.push(Q("KL3070",`Duplicate COMPONENT "${s.name}": keeping the first declaration \u2014 rename or remove one`,s.nameSpan??s.span));continue}if(a.add(s.name),r.has(s.name)&&e.push(me("KL3070",`COMPONENT "${s.name}" overrides the installed registry component "${s.name}" on this page: the page declaration wins \u2014 rename it to use the installed one`,s.nameSpan??s.span)),r.set(s.name,s),Qa(s,e),!i.has(s.name)){let o=!1;for(let l of[...t.components,...n])se(l.body,c=>{c.kind==="Use"&&c.component===s.name&&(o=!0)});o||e.push(me("KL3070",`COMPONENT "${s.name}" is never used: add USE "${s.name}" to the page body or remove the declaration`,s.nameSpan??s.span))}}return r}function ro(t,e,n){let r=[],i=t.page;if(i===null)return r;let a=Hd(i,e,n,r);if(e.projectStyles&&(i.styles=eo(e.projectStyles,i.styles)),i.body){i.body.children=ur(i.body.children,e,n,r,a?[a]:[],void 0),e.externalComponentDiagnostics&&r.push(...e.externalComponentDiagnostics);let s=Vd(i,r,e.externalComponents??[]);i.body.children=Tn(i.body.children,s,e,n,r,[]),i.body.children=no(i.body.children,e,r),qd(i.body.children,a,e.pagePath)}return Wd(i,e,r),Yd(i,e),r}function zd(t){let e=new Set;for(let n of t.matchAll(/<img[^>]+src="([^"]+)"/gi))e.add(n[1]);for(let n of t.matchAll(/"src"\s*:\s*"([^"]+)"/g))e.add(n[1]);return 1+e.size}function Xd(t,e=3){return Object.entries(t).filter(([,n])=>n>0).sort((n,r)=>r[1]-n[1]).slice(0,e).map(([n,r])=>`${n} ${ft(r)}`).join(", ")}var Jd={bytes:0,gzipBytes:0,requests:0,budgetLimit:null,budgetOk:null,externalRequests:0,requestBudgetLimit:null,requestBudgetOk:null,budgetRelaxed:null,requestBudgetRelaxed:null,proofBytes:0,assetBytes:0};function Zd(t){if(t.knownPages!==void 0)return t.knownPages;let e=t.expand?.pages,n=t.sourceName!==void 0?t.sourceName.split(/[\\/]/).pop()?.replace(/\.kelik$/i,".html"):void 0;if(e!==void 0&&e.length>0){let i=t.sourceName!==void 0?e.find(a=>a.file.split(/[\\/]/).pop()===t.sourceName?.split(/[\\/]/).pop())?.path:void 0;return{paths:e.map(a=>a.path),authoritative:!0,currentPage:t.expand?.pagePath??i??n}}let r=t.expand?.pagePath??n;if(r!==void 0&&r!=="")return{paths:[r],authoritative:!1,currentPage:r}}function Qd(t,e,n){let r=[];return se(t.page?.body?.children??[],i=>{let a=(s,o)=>{if(!s)return;let l=s.trim();r.push(l),!/^(https?:|data:|\/\/)/i.test(l)&&e.assets[l]===void 0&&n.push(me("KL3062",`Image "${l}" has no entry in the asset manifest: run \`kelik assets\` to generate responsive variants (the original image is used meanwhile)`,o))};if(i.kind==="Image"||i.kind==="Slide"){let s=w(i.props,"SOURCE")??w(i.props,"SRC");a(s&&typeof s.value=="string"?s.value:void 0,s?.span??i.span)}if(i.kind==="Container"){let s=w(i.props??[],"BACKGROUNDIMAGE");a(s&&typeof s.value=="string"?s.value:void 0,s?.span??i.span)}}),pi(e,[...new Set(r)])}function ps(t){let e=t?.page?.head;if(!e)return null;let n=w(e.props,"TARGET");if(!n||typeof n.value!="string")return null;let r=n.value.trim().toLowerCase();return r==="html"||r==="canvas"?r:null}function ep(t,e){return e??ps(t)??"html"}function io(t,e={}){let n=tp(t,e);return e.lang===void 0?n:{...n,diagnostics:Va(n.diagnostics,e.lang)}}function tp(t,e={}){let n=ks(e.plugins??[]),{ast:r,diagnostics:i}=gs(t,n),a=e.edit??wa(r),s=ep(r,e.target),o=a?"canvas":s,l=a&&s!=="canvas"&&(e.target==="html"||ps(r)==="html")?ps(r)==="html"&&e.target===void 0?'Edit mode selects the canvas target (editing is a canvas feature); this page declares TARGET "html", which edit mode overrides.':'Edit mode selects the canvas target (editing is a canvas feature); the "html" target is overridden.':null,c=[...i];if(r&&r.page&&c.push(...ro(r,e.expand??{},n)),r&&r.page){if(e.supabase)for(let O of r.page.data)O.backend==="supabase"&&(O.supabaseUrl||(O.supabaseUrl=e.supabase.url),O.props.some($=>$.name==="ANONKEY")||O.props.push({name:"ANONKEY",value:e.supabase.anonKey,span:O.span}));if(e.sql)for(let O of r.page.data)O.backend!=="mysql"&&O.backend!=="postgres"||O.apiUrl||(O.apiUrl=e.sql.apiUrl);c.push(...ta(r,n,{dataRepos:e.dataRepos,knownPages:Zd(e)}))}if(!r||!r.page||fs(c))return{output:null,html:null,diagnostics:c,ast:r,target:o,stats:{...Jd},bytes:0,proof:null,parts:{},edit:a,editNote:l,editSpans:[]};let d=an(r)??e.defaultBudget??null,p=on(r)??e.defaultRequestBudget??null,u=ln(r),f=e.assets?Qd(r,e.assets,c):0,h=qa(r,o,n,d,{edit:a?{source:t,file:e.sourceName}:null,assets:e.assets,requestBudget:p}),{html:b,bytes:m,proof:y,parts:x,proofBytes:g,editSpans:T}=h,L={bytes:m,gzipBytes:fr(b).length,requests:zd(b),budgetLimit:d,budgetOk:d===null?null:m+f<=d,externalRequests:y.requests,requestBudgetLimit:p,requestBudgetOk:p===null?null:y.requests<=p,budgetRelaxed:u.bytes??null,requestBudgetRelaxed:u.requests??null,proofBytes:g,assetBytes:f},C=!1;if(d!==null){let $=(r.page.head?w(r.page.head.props,"BUDGET"):void 0)?.span??r.page.span;if(m+f>d){let H=m+f-d,R=`${o} output is ${ft(m)}${f>0?` plus ${ft(f)} of assets`:""}, over the ${ft(d)} budget by ${ft(H)}. Largest contributors: ${Xd(x)}`;u.bytes!==void 0?c.push(me("KL3086",`Budget exceeded but relaxed: ${R}. RELAXED reason recorded in the proof: "${u.bytes}"`,$)):(c.push(Q("KL3022",`Budget exceeded: ${R}`,$)),C=!0)}else m+f>=d*.9&&c.push(me("KL3023",`Near budget: ${o} output is ${ft(m+f)}, within 10% of the ${ft(d)} budget (${ft(d-m-f)} to spare)`,$))}if(p!==null&&y.requests>p){let $=(r.page.head?w(r.page.head.props,"REQUESTS"):void 0)?.span??r.page.span,H=`${o} output makes ${y.requests} external request(s) (distinct http(s) image/video URLs), over the REQUESTS budget of ${p} by ${y.requests-p}. Self-host the media or raise REQUESTS.`;u.requests!==void 0?c.push(me("KL3086",`Request budget exceeded but relaxed: ${H} RELAXED reason recorded in the proof: "${u.requests}"`,$)):(c.push(Q("KL3085",`Request budget exceeded: ${H}`,$)),C=!0)}return C?{output:null,html:null,diagnostics:c,ast:r,target:o,stats:L,bytes:m,proof:y,parts:x,edit:a,editNote:l,editSpans:T}:{output:b,html:b,diagnostics:c,ast:r,target:o,stats:L,bytes:m,proof:y,parts:x,edit:a,editNote:l,editSpans:T}}function np(t){let e=t.match(/\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g)??[];for(let n of e)try{let r=n.split(".")[1],i=Buffer.from(r.replace(/-/g,"+").replace(/_/g,"/"),"base64").toString("utf8");if(JSON.parse(i).role==="service_role")return!0}catch{}return!1}function so(t,e){let n=e;for(;n<t.length&&/\s/.test(t[n]);)n+=1;let r=t[n];if(r!=="{"&&r!=="[")return null;let i=0,a=!1,s=!1;for(let o=n;o<t.length;o+=1){let l=t[o];if(a){s?s=!1:l==="\\"?s=!0:l==='"'&&(a=!1);continue}if(l==='"')a=!0;else if(l==="{"||l==="[")i+=1;else if((l==="}"||l==="]")&&(i-=1,i===0))try{return JSON.parse(t.slice(n,o+1))}catch{return null}}return null}function rp(t){let e=t.indexOf("var S="),n=t.indexOf("var T="),r=e===-1?null:so(t,e+6),i=n===-1?null:so(t,n+6);return{scene:Array.isArray(r)?r:null,theme:i}}function ip(t){let e=/<div class="kelik-mirror" id="kelik-text"[^>]*>/.exec(t);if(e===null)return null;let n=e.index+e[0].length,r=/<\/?div\b[^>]*>/gi;r.lastIndex=n;let i=1,a;for(;(a=r.exec(t))!==null;)if(a[0].startsWith("</")){if(i-=1,i===0)return t.slice(n,a.index)}else a[0].endsWith("/>")||(i+=1);return null}function sp(t){let e=/<body[^>]*>([\s\S]*?)<\/body>/i.exec(t);return e!==null?e[1]:t}function ao(t){let e=/<style[^>]*>([\s\S]*?)<\/style>/i.exec(t);return e!==null?e[1]:""}function ap(t){let e=0,n=r=>{r.t==="img"&&(e+=1),r.t==="car"&&(e+=r.slides.length),r.t==="box"&&(r.st?.img&&(e+=1),r.c.forEach(n)),r.t==="form"&&r.c.forEach(n),r.t==="plugin"&&(r.ops.forEach(n),r.c.forEach(n))};return t.forEach(n),e}function op(t){let e=[],n=r=>{if(r.t==="h"&&e.push(r.l),r.t==="form"&&(r.title&&e.push(2),r.c.forEach(n)),r.t==="data"&&(r.view==="table"||r.view==="form")&&e.push(2),r.t==="box"&&r.c.forEach(n),r.t==="plugin"&&(r.ops.forEach(n),r.c.forEach(n)),r.t==="modal"&&(e.push(2),r.c.forEach(n)),r.t==="tabs")for(let i of r.tabs)i.c.forEach(n);if(r.t==="acc")for(let i of r.items)i.c.forEach(n)};return t.forEach(n),e}function lp(t,e){let n=!1,r=i=>{i.t==="a"&&i.href===ht&&i.x===e&&(n=!0),(i.t==="box"||i.t==="form")&&i.c.forEach(r),i.t==="plugin"&&(i.ops.forEach(r),i.c.forEach(r))};return t.forEach(r),n}function us(t,e){let n=t.split(".").map(Number),r=e.split(".").map(Number);for(let i=0;i<3;i+=1){let a=(n[i]??0)-(r[i]??0);if(a!==0)return a}return 0}function cp(t,e){let n=new Set,r=0,i=e==="html"?t.replace(/<script[\s\S]*?<\/script>/g,"").replace(/<style[\s\S]*?<\/style>/g,""):t,a=s=>(i.match(s)??[]).length;if(e==="html"){let s=[...i.matchAll(/<button[^>]*data-kelik-onclick="([A-Z]+)(?::[^"]*)?"[^>]*>/g)].filter(f=>!f[0].includes("k-modal-close"));r+=s.length;for(let f of s){let h=f[1];(h==="TOGGLE"||h==="SHOW"||h==="HIDE")&&n.add("toggle"),h==="COPY"&&n.add("copy"),h==="SHARE"&&n.add("share")}let o=a(/data-kelik-tabs[\s>]/g),l=a(/data-kelik-acc[\s>]/g),c=a(/<dialog data-kelik-modal/g),d=a(/data-countdown=/g),p=a(/data-hours=/g),u=a(/data-reveal=/g);o>0&&n.add("tabs"),l>0&&n.add("accordion"),c>0&&n.add("modal"),d>0&&n.add("countdown"),p>0&&n.add("openhours"),u>0&&n.add("reveal"),a(/data-showif=/g)>0&&n.add("showif"),r+=o+l+c+d+p+u}else{let s=[...t.matchAll(/"ix":"([A-Z]+)(?::[^"]*)?"/g)];r+=s.length;for(let f of s){let h=f[1];(h==="TOGGLE"||h==="SHOW"||h==="HIDE")&&n.add("toggle"),h==="COPY"&&n.add("copy"),h==="SHARE"&&n.add("share")}let o=a(/"t":"tabs"/g),l=a(/"t":"acc"/g),c=a(/"t":"modal"/g),d=a(/"t":"dyn","k":"count"/g),p=a(/"t":"dyn","k":"hours"/g),u=a(/"rev":"/g);o>0&&n.add("tabs"),l>0&&n.add("accordion"),c>0&&n.add("modal"),d>0&&n.add("countdown"),p>0&&n.add("openhours"),u>0&&n.add("reveal"),a(/"sif":\[/g)>0&&n.add("showif"),r+=o+l+c+d+p+u}return{kinds:[...n].sort(),count:r}}function dp(t,e){let n=new Set,r=0,i=[];if(e==="html"){let s=t.replace(/<script[\s\S]*?<\/script>/g,"").replace(/<style[\s\S]*?<\/style>/g,"");for(let o of s.matchAll(/data-kelik-fx="([^"]*)"/g))for(let l of o[1].split(/\s+/).filter(Boolean))n.add(l),r+=1;for(let o of s.matchAll(/data-fx-particles='([^']*)'/g)){let l=o[1].replace(/&#39;/g,"'").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&amp;/g,"&");try{let c=JSON.parse(l);typeof c.n=="number"&&i.push(c.n)}catch{i.push(-1)}}}else{let s=0;for(;;){let o=t.indexOf('"fx":',s);if(o<0)break;let l=t.indexOf("{",o);if(l<0)break;let c=0,d=l,p=!1;for(let u=l;u<t.length;u++){let f=t[u];if(p){f==="\\"?u++:f==='"'&&(p=!1);continue}if(f==='"')p=!0;else if(f==="{")c++;else if(f==="}"&&(c--,c===0)){d=u;break}}try{let u=JSON.parse(t.slice(l,d+1));u.p!==void 0&&(n.add("particles"),r+=1,i.push(typeof u.p.n=="number"?u.p.n:-1)),u.g!==void 0&&(n.add("gradient"),r+=1),u.px!==void 0&&(n.add("parallax"),r+=1),u.rv!==void 0&&(n.add("reveal"),r+=1)}catch{}s=d+1}}let a=i.length>0?[i.reduce((s,o)=>s+o,0),Math.max(...i)]:void 0;return{kinds:[...n].sort(),count:r,...a?{particles:a}:{}}}function pp(t){let e=t.a11y;if(e===null||typeof e!="object"||Array.isArray(e))return"the proof has no a11y section";let n=e,r=a=>Array.isArray(a)&&a.length===3&&typeof a[0]=="number"&&typeof a[1]=="number"&&typeof a[2]=="boolean";if(!r(n.alt))return"a11y.alt is missing or malformed (expected [images, withAlt, ok])";let i=n.headings;if(!Array.isArray(i)||i.length!==2||!Array.isArray(i[0])||!i[0].every(a=>typeof a=="number")||typeof i[1]!="boolean")return"a11y.headings is missing or malformed (expected [levels, ok])";if(!Array.isArray(n.contrast))return"a11y.contrast is missing or malformed (expected an array of pairs)";if(n.tapTargets!==void 0&&!r(n.tapTargets))return"a11y.tapTargets is malformed (expected [targets, passing, ok])";if(n.formLabels!==void 0&&!r(n.formLabels))return"a11y.formLabels is malformed (expected [fields, labelled, ok])";if(n.checks!==void 0){let a=n.checks,s=["alt","headings","contrast","tap-targets","form-labels"];if(a===null||typeof a!="object"||Array.isArray(a)||!s.every(o=>typeof a[o]=="boolean"))return"a11y.checks is malformed (expected alt, headings, contrast, tap-targets, form-labels results)"}return null}function up(t,e){let n=[],r=[];for(let a of t.matchAll(/data-destinations="([^"]+)"/g)){let s;try{s=JSON.parse(Lt(a[1]))}catch{n.push("a data-destinations attribute is not valid JSON");continue}if(!Array.isArray(s)){n.push("a data-destinations attribute is not a list");continue}for(let o of s){if(typeof o?.n!="string"||typeof o?.u!="string"||!Array.isArray(o?.f)){n.push("a data-destinations entry is malformed");continue}let l="";try{l=new URL(o.u).host}catch{n.push(`destination "${o.n}" endpoint is not a valid URL`)}r.push({name:o.n,host:l,fields:o.f.map(c=>String(c))})}}let i=a=>[...a].sort((s,o)=>s.name===o.name?s.host.localeCompare(o.host):s.name.localeCompare(o.name));if(e!==null){let a=[],s=o=>{if(o.t==="form"&&o.dst)for(let l of o.dst){let c="";try{c=new URL(l.u).host}catch{n.push(`scene destination "${l.n}" endpoint is not a valid URL`)}a.push({name:l.n,host:c,fields:[...l.f]})}(o.t==="box"||o.t==="form")&&o.c.forEach(s),o.t==="plugin"&&(o.ops.forEach(s),o.c.forEach(s)),o.t==="tabs"&&o.tabs.forEach(l=>l.c.forEach(s)),o.t==="acc"&&o.items.forEach(l=>l.c.forEach(s)),o.t==="modal"&&o.c.forEach(s)};e.forEach(s),ge(i(a))!==ge(i(r))&&n.push("scene destinations and mirror data-destinations disagree")}return{destinations:i(r),problems:n}}function oo(t){let e=[],n=be(t),r=t.includes('class="kelik-mirror"')&&t.includes("<canvas"),i=r?"canvas":"html",a=Is(t),s=a.fromComment??a.fromMeta;if(e.push({name:"proof-present",ok:a.fromComment!==null&&a.fromMeta!==null,detail:a.fromComment!==null&&a.fromMeta!==null?"proof record found in comment and meta":'proof record missing or unparseable (comment and <meta name="kelik-proof"> required)'}),s===null)return{ok:!1,target:i,bytes:n,proof:null,claims:e};e.push({name:"proof-consistent",ok:a.fromComment!==null&&a.fromMeta!==null&&ge(a.fromComment)===ge(a.fromMeta),detail:"comment and meta proof records agree"});let o=s.v===1&&/^\d+\.\d+\.\d+$/.test(s.kelik)&&s.kelik.split(".")[0]===it.split(".")[0]&&us(s.kelik,it)<=0&&s.spec.split(".")[0]===He.split(".")[0];e.push({name:"compiler-version",ok:o,detail:`proof claims kelik ${s.kelik} / spec ${s.spec} (verifier: ${it} / ${He})`,expected:it,actual:s.kelik}),e.push({name:"target",ok:s.target===i,detail:`document is a ${i} document`,expected:i,actual:s.target});let l=pp(s),c=us(s.kelik,"3.10.0")>=0||s.a11y?.tapTargets!==void 0||s.a11y?.formLabels!==void 0||s.a11y?.checks!==void 0;e.push({name:"a11y-section",ok:l===null,detail:l===null?"a11y section present and well-formed (alt, headings, contrast, tap targets, form labels, checks)":`a11y section problem: ${l}`}),e.push({name:"bytes",ok:s.bytes===n,detail:`document is ${n} bytes`,expected:n,actual:s.bytes});let d=Ni(t);e.push({name:"gzip",ok:s.gzip===d,detail:`document gzips to ${d} bytes`,expected:d,actual:s.gzip});let p=Di(t,s);e.push({name:"build-hash",ok:s.build===p,detail:s.build===p?"build hash matches normalised document":"build hash mismatch \u2014 document or proof was modified after compilation",expected:p,actual:s.build});let u,f,h,b,m="",y,x="",g,T,L,C,O,$,H=null;if(r){let{scene:S,theme:D}=rp(t),U=ip(t);if(S===null||D===null||U===null)return e.push({name:"canvas-structure",ok:!1,detail:"could not extract scene, theme or mirror from the canvas document"}),{ok:!1,target:i,bytes:n,proof:s,claims:e};u=sn(os(S)),f=sn(At(U)),h=Or([...cs(S),...Ft(U)]),b=Lr(U);let j=ap(S);j!==b[0]&&(m=` (scene has ${j} images, mirror has ${b[0]})`),y=Tr(U);let ce=op(S);ge(ce)!==ge(y)&&(x=` (scene headings [${ce.join(",")}] differ from mirror [${y.join(",")}])`),H=S;let J=Er(D,ls(S,D));$=J,g=l===null&&ge(J)===ge(s.a11y.contrast),T=`${J.length} contrast pairs recomputed from the embedded theme`,C=Nr(S,D.base),O=Ar(U),L=lp(S,rn(n))&&U.includes(ht)}else{let S=sp(t),D=sn(At(S));u=D,f=D,h=Or(Ft(S)),b=Lr(S),y=Tr(S);let U=wr(ao(t),S);$=U,g=l===null&&ge(U)===ge(s.a11y.contrast),T=`${U.length} contrast pairs recomputed from the stylesheet`,C=Cr(ao(t),S),O=Ar(S),L=S.includes(`<a href="${ht}">${rn(n)}</a>`)}e.push({name:"visible-hash",ok:s.visible===u,detail:"visible-text hash recomputed from the document",expected:u,actual:s.visible}),e.push({name:"mirror-hash",ok:s.mirror===f,detail:"mirror-text hash recomputed from the document",expected:f,actual:s.mirror}),e.push({name:"mirror-equivalent",ok:u===f&&s.mirrorOk===!0,detail:u===f?"visible text and mirror text are identical (no cloaking)":"visible text and mirror text DIFFER"}),e.push({name:"requests",ok:s.requests===h,detail:`${h} external request(s) on load (distinct http(s) image/video URLs)`,expected:h,actual:s.requests});let R=l===null&&ge(b)===ge(s.a11y.alt)&&m==="";e.push({name:"a11y-alt",ok:R,detail:`${b[1]}/${b[0]} images carry alt text${m}`,expected:b,actual:l===null?s.a11y.alt:null});let G=[y,Ri(y)];e.push({name:"a11y-headings",ok:l===null&&ge(G)===ge(s.a11y.headings)&&x==="",detail:`heading levels [${y.join(", ")}]${G[1]?" \u2014 sane order":" \u2014 skipped level or missing H1"}${x}`,expected:G,actual:l===null?s.a11y.headings:null});let ee=$.filter(S=>S[4]===!1);if(e.push({name:"a11y-contrast",ok:g,detail:T+(ee.length>0?`; below 4.5: ${ee.map(S=>`${S[0]} ${S[3]}`).join(", ")}`:"; all pairs \u2265 4.5"),expected:"recomputed pairs",actual:l===null?s.a11y.contrast:null}),c){let S=s.a11y?.tapTargets??[0,0,!0],D=s.a11y?.formLabels??[0,0,!0];e.push({name:"a11y-tap-targets",ok:l===null&&ge(C)===ge(S),detail:`${C[1]}/${C[0]} tap targets measure at least 44px tall`,expected:C,actual:l===null?S:null}),e.push({name:"a11y-form-labels",ok:l===null&&ge(O)===ge(D),detail:`${O[1]}/${O[0]} form fields carry an accessible label`,expected:O,actual:l===null?D:null});let U=Pi(b,G,$,C,O),j=Os(s.a11y?.checks);e.push({name:"a11y-checks",ok:l===null&&ge(U)===ge(j),detail:`per-check results: ${U.map(ce=>`${ce.name} ${ce.ok?"pass":"fail"}`).join(", ")}`,expected:U,actual:l===null?j:null})}if(s.budget===null)e.push({name:"budget",ok:!0,detail:s.budgetRelaxed!==void 0&&s.budgetRelaxed.trim()!==""?`no byte budget applies (relaxed: ${s.budgetRelaxed})`:"no budget applies to this page"});else{let[S,D]=s.budget,U=s.assets?.bytes??0,j=n+U<=S,ce=s.budgetRelaxed!==void 0&&s.budgetRelaxed.trim()!=="";e.push({name:"budget",ok:D===j&&(j||ce),detail:j?`${n} bytes${U>0?` + ${U} asset bytes`:""} within the ${S}-byte budget`:ce?`${n} bytes${U>0?` + ${U} asset bytes`:""} exceeds the ${S}-byte budget, explicitly relaxed: ${s.budgetRelaxed}`:`${n} bytes${U>0?` + ${U} asset bytes`:""} EXCEEDS the ${S}-byte budget`,expected:[S,j],actual:s.budget})}{let S=s.requestBudget;if(S==null)e.push({name:"request-budget",ok:!0,detail:"no request budget applies to this page"});else{let[D,U]=S,j=h<=D,ce=s.requestBudgetRelaxed!==void 0&&s.requestBudgetRelaxed.trim()!=="";e.push({name:"request-budget",ok:U===j&&(j||ce),detail:j?`${h} external request(s) within the ${D}-request budget`:ce?`${h} external request(s) exceeds the ${D}-request budget, explicitly relaxed: ${s.requestBudgetRelaxed}`:`${h} external request(s) EXCEEDS the ${D}-request budget`,expected:[D,j],actual:S})}}{let S=cp(t,i),D=s.interactions,U=[];S.kinds.length>0&&D===void 0&&U.push("document uses interactions but the proof claims none"),D!==void 0&&(JSON.stringify(D.kinds)!==JSON.stringify(S.kinds)&&U.push(`kinds differ: proof [${D.kinds.join(", ")}], document [${S.kinds.join(", ")}]`),D.count!==S.count&&U.push(`count differs: proof ${D.count}, document ${S.count}`)),(S.kinds.length>0||D!==void 0)&&e.push({name:"interactions",ok:U.length===0,detail:U.length===0?`${S.count} interactive element(s): ${S.kinds.join(", ")}`:U.join("; "),expected:S,actual:D??null})}{let S=dp(t,i),D=s.effects,U=[];if(S.kinds.length>0&&D===void 0&&U.push("document uses effects but the proof claims none"),D!==void 0){JSON.stringify(D.kinds)!==JSON.stringify(S.kinds)&&U.push(`kinds differ: proof [${D.kinds.join(", ")}], document [${S.kinds.join(", ")}]`),D.count!==S.count&&U.push(`count differs: proof ${D.count}, document ${S.count}`);let j=D.particles??null,ce=S.particles??null;if(JSON.stringify(j)!==JSON.stringify(ce)&&U.push(`particle usage differs: proof ${JSON.stringify(j)}, document ${JSON.stringify(ce)}`),S.particles!==void 0){let[J,le]=S.particles,Ne=le>160||J>320,Xe=(D.particleRelaxed??[]).filter(nt=>nt.trim()!=="");Ne&&Xe.length===0&&U.push(`particle usage (${J} total, ${le} largest) exceeds the budget (160 per effect, 320 per page) with no RELAXED reason recorded`)}}(S.kinds.length>0||D!==void 0)&&e.push({name:"effects",ok:U.length===0,detail:U.length===0?`${S.count} effect(s): ${S.kinds.join(", ")}${S.particles?`; particles ${S.particles[0]} total, ${S.particles[1]} largest (budget 160/320)`:""}`:U.join("; "),expected:S,actual:D??null})}{let S=i==="html"?(t.match(/<img[^>]+srcset=/g)??[]).length:(t.match(/"vars":\[/g)??[]).length,D=s.assets;if(S>0||D!==void 0){let U=D!==void 0&&D.images===S;e.push({name:"assets",ok:U,detail:U?`${S} responsive image(s), ${D.bytes} typical-variant bytes`:D===void 0?"document carries responsive images but the proof claims no assets":`responsive image count differs: proof ${D.images}, document ${S}`,expected:S,actual:D?.images??null})}}e.push({name:"badge",ok:s.badge===L,detail:s.badge?L?`badge present with correct size text "${rn(n)}"`:"proof claims a badge but none (with the correct size) was found":L?"badge found but proof claims none":"no badge (as claimed)",expected:L,actual:s.badge});let F=/<script type="application\/json" id="kelik-data-config">([\s\S]*?)<\/script>/.exec(t);if(F!==null||s.data!==void 0){let S=null;try{S=F?JSON.parse(F[1]):null}catch{S=null}let D=S?.tables??[],U=s.data?.tables??[],j=[];F===null&&j.push("proof claims data tables but no kelik-data-config is embedded"),s.data===void 0&&j.push("document embeds a kelik-data-config but the proof claims no data tables"),F!==null&&S===null&&j.push("kelik-data-config is not valid JSON");for(let W of U){let k=D.find(M=>M.name===W.name);if(!k){j.push(`table "${W.name}" claimed in proof is missing from the config`);continue}ti(k)!==W.schema&&j.push(`table "${W.name}" schema hash differs`),k.repo!==W.repo&&j.push(`table "${W.name}" repository differs`),k.submit!==W.submit&&j.push(`table "${W.name}" submit mode differs`),k.fields.filter(M=>M.private).length!==W.priv&&j.push(`table "${W.name}" PRIVATE-field count differs`)}for(let W of D)U.some(k=>k.name===W.name)||j.push(`config table "${W.name}" is not claimed in the proof`);let ce=new Set(D.map(W=>W.name));for(let W of D)for(let k of W.fields)k.relation!==void 0&&!ce.has(k.relation)&&j.push(`field "${k.name}" of table "${W.name}" relates to "${k.relation}", which is not a table in this page`);let J=S,le=(W,k)=>JSON.stringify([...W].sort())===JSON.stringify([...k].sort());le(s.data?.functions??[],(J?.functions??[]).map(W=>W.name))||j.push("FUNCTION declarations in the proof do not match the embedded config"),le(s.data?.triggers??[],(J?.triggers??[]).map(W=>`${W.event} ${W.table} ${W.call}`))||j.push("ON trigger declarations in the proof do not match the embedded config"),le(s.data?.schedules??[],(J?.schedules??[]).map(W=>`${W.name} ${W.cron}`))||j.push("SCHEDULE declarations in the proof do not match the embedded config"),le(s.data?.apis??[],(J?.apis??[]).map(W=>`${W.table}:${W.access}`))||j.push("API declarations in the proof do not match the embedded config"),e.push({name:"data-schema",ok:j.length===0,detail:j.length===0?`${U.length} data table(s): schema hashes recomputed from the embedded config match the proof`:j.join("; "),expected:U.map(W=>`${W.name}:${W.schema.slice(0,12)}`),actual:D.map(W=>`${W.name}:${ti(W).slice(0,12)}`)});let Xe=["AES-GCM","PBKDF2","600000","kelik-field-v2","kelik-data:"].filter(W=>!t.includes(W)),nt=/\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b|github_pat_[A-Za-z0-9_]{20,}/.test(t),Pt=/innerHTML\s*=/.test(t.slice(t.indexOf("kelik-data-config"))),St=D.filter(W=>W.visibility==="public"&&W.fields.some(k=>k.private)),Et=D.filter(W=>W.backend==="supabase"&&W.public&&W.fields.some(k=>k.private)),Dt=/\bsb_secret_[A-Za-z0-9_-]{10,}\b/.test(t)||np(t),Oe=[];Xe.length>0&&Oe.push(`runtime encryption markers missing: ${Xe.join(", ")}`),nt&&Oe.push("a token-like secret is embedded in the document"),Dt&&Oe.push("a Supabase service-role secret is embedded in the document"),Pt&&Oe.push("the data runtime assigns innerHTML (record text must render via textContent)"),St.length>0&&Oe.push(`PRIVATE fields target a public repository: ${St.map(W=>W.name).join(", ")}`),Et.length>0&&Oe.push(`PRIVATE fields on PUBLIC Supabase tables: ${Et.map(W=>W.name).join(", ")}`),e.push({name:"data-encryption",ok:Oe.length===0,detail:Oe.length===0?"AES-GCM + PBKDF2 (600000 iterations, format v2 with AAD) runtime present; no embedded token or service-role secret; no innerHTML record rendering; no PRIVATE fields target a public repository or PUBLIC table":Oe.join("; ")});let Je=s.data?.payments?.links??[];if(Je.length>0){let W=Je.filter(k=>!t.includes(k));e.push({name:"data-payments",ok:W.length===0,detail:W.length===0?`${Je.length} Stripe Payment Link(s) claimed and present; card data stays on Stripe`:`claimed Payment Link(s) missing from the document: ${W.join(", ")}`,expected:Je,actual:Je.filter(k=>t.includes(k))})}}let oe=[...t.matchAll(/data-endpoint="([^"]+)"/g)].map(S=>S[1]),X=up(t,H);if(s.forms!==void 0||oe.length>0||X.destinations.length>0){let S=[];s.forms===void 0&&S.push("document carries form endpoints but the proof claims no forms");let D=new Set;for(let J of oe)try{D.add(new URL(J).host)}catch{S.push(`form endpoint "${J}" is not a valid URL`)}for(let J of X.destinations)J.host!==""&&D.add(J.host);for(let J of s.forms?.hosts??[])D.has(J)||S.push(`proof claims form host "${J}" but no form posts there`);for(let J of D)(s.forms?.hosts??[]).includes(J)||S.push(`form posts to "${J}" but the proof does not claim it`);let U=s.forms?.honeypot??"botcheck";!t.includes(`name="${U}"`)&&!t.includes("botcheck")&&S.push(`honeypot field "${U}" is missing from the document`),t.includes("fetch(")||S.push("no fetch-based form runtime found (forms cannot deliver)"),t.includes("Your message has been received.")&&!t.includes("data-success")&&!t.includes("f.ok")&&S.push("a static success message is present without a confirmed-delivery runtime"),e.push({name:"form-endpoint",ok:S.length===0,detail:S.length===0?`${s.forms?.count??0} form(s): endpoints match the proof, honeypot present, success requires a confirmed response`:S.join("; "),expected:s.forms?.hosts??[],actual:[...D].sort()});let j=s.forms?.destinations,ce=us(s.kelik,"3.10.0")>=0;if(j!==void 0||X.destinations.length>0||ce){let J=[...X.problems];ge(j??[])!==ge(X.destinations)&&J.push("proof destinations do not match the document's data-destinations"),e.push({name:"form-destinations",ok:J.length===0,detail:J.length===0?X.destinations.length>0?`${X.destinations.length} destination(s): ${X.destinations.map(le=>`${le.name} (${le.fields.length} field(s) \u2192 ${le.host})`).join(", ")}`:"no routed destinations (legacy single-endpoint delivery)":J.join("; "),expected:X.destinations,actual:j??null})}}if(s.integrations!==void 0){let S=[];if(s.integrations.analytics!==void 0){let D=s.integrations.analytics;(!t.includes(`gtag/js?id=${D}`)||!t.includes(`gtag('config','${D}')`))&&S.push(`GA4 snippet for ${D} is missing or altered`)}if(s.integrations.business!==void 0){let D=s.integrations.business,U=[...t.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(ce=>ce[1]),j=null;for(let ce of U)try{let J=JSON.parse(ce.replace(/\\u003c/g,"<"));J["@type"]===D.type&&J.name===D.name&&(j={type:D.type,name:D.name})}catch{S.push("a JSON-LD block is not valid JSON")}j===null&&S.push(`LocalBusiness JSON-LD (${D.type} "${D.name}") is missing or altered`)}e.push({name:"integrations",ok:S.length===0,detail:S.length===0?"GA4 snippet and LocalBusiness JSON-LD match the proof":S.join("; ")})}return{ok:e.every(S=>S.ok),target:i,bytes:n,proof:s,claims:e}}var lo={compile:io,verifyDocument:oo,COMPILER_VERSION:it,SPEC_VERSION:He};globalThis.Kelik=lo;var rh=lo;})();
