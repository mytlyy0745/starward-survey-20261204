// Audio stub: the exact API the game calls. Every function is no-op-safe — the real
// synthesized sound module is swapped in later by the coordinator, and the game must play
// identically with this stub in place (including headless, where there is no audio at all).

export const audio = {
  /** Prepare audio (called once, on the first user gesture). */
  init() {},
  /** Mute or unmute all sound. */
  setMuted(_muted) {},
  /** Continuous engine hum while thrusting; call every frame with true/false. */
  thrust(_on) {},
  /** Short chime when a scan pulse fires. */
  scan() {},
  /** Bright blip when a crystal is mined. */
  pickup() {},
  /** Low warning when the hull takes a hit. */
  alarm() {},
  /** Fanfare when the mission completes. */
  win() {},
  /** Low tone when the ship is lost. */
  lose() {},
};
