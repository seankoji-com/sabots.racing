/** The Unity player's files as the website serves them: see tools/unity/plugin.ts. */
declare module "virtual:unity-player" {
  const player: {
    data: string; wasm: string; framework: string; loader: string;
    /** Bytes to be read in all, once unpacked, for a progress figure. */
    bytes: number;
    /** The river without a boat on it, for each time of day, to show until Unity can draw. */
    still: Record<"morning" | "afternoon" | "evening", string>;
  };
  export default player;
}
