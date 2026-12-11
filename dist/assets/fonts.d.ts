export interface FontDef {
    family: string;
    source: string;
    weight?: string;
    style?: string;
    display?: string;
}
export declare function isGoogleFont(source: string): boolean;
export declare function googleFontsUrl(defs: FontDef[]): string | null;
export declare function fontFaceCss(defs: FontDef[]): string;
export declare function fontPreloads(defs: FontDef[]): string[];
export declare function validateFontDef(def: FontDef): string | null;
