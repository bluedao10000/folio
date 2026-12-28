export type CoverageRow = {
  characterId: string;
  displayName: string;
  inCast: boolean;
  missingPack: boolean;
  creditedAs?: string;
  issue?: "missingCharacter" | "ambiguous" | "noRelease" | "unmatched";
  episode?: number;
  href?: string;
};
