// The transport's numbers and the round-trip estimate its timeouts follow (docs/NETSTACK.md section 3.4). Pure. `transport.ts` holds the flow that uses them.

/** Placeholder numbers for the balance pass. */
export const TRANSPORT = {
  /** A segment that has been sent this many times beyond the first and is still not acknowledged fails the transfer. */
  maxRetries: 8,
  /** Before the first round-trip sample the timeout is `max(rtoMin, rtoMul x rtt guess)` ticks; after it, `srtt + rttvarMul x rttvar` (at least `rtoMin`). Each timeout in a row doubles it, at most `rtoMax`. */
  rtoMin: 3,
  rtoMul: 3,
  rttvarMul: 4,
  rtoMax: 96,
  /** The most segments a flow has in flight, and the weight of a new round-trip sample in the average (`rttGain`) and in the deviation (`rttvarGain`). */
  cwndMax: 64,
  rttGain: 0.125,
  rttvarGain: 0.25,
} as const;

/**
 * What a sender has learned of the round trip to a receiver: the smoothed time and its mean deviation (RFC 6298). Until the first sample it holds a guess. The flows of a link share one, so what
 * the first download learns (a receiver that is slow to answer) is there for the next.
 */
export class RttEstimate {
  srtt: number;
  rttvar: number;
  /** A round trip has been measured: `srtt` and `rttvar` follow the acknowledgements, not the first guess. */
  sampled = false;

  constructor(guess: number) {
    this.srtt = Math.max(1, guess);
    this.rttvar = this.srtt / 2;
  }

  /** The timeout this round trip gives, in ticks and before any backoff: a multiple of the guess until the first sample, then `srtt + 4 x rttvar`. */
  get rto(): number {
    const base = this.sampled
      ? Math.ceil(this.srtt + TRANSPORT.rttvarMul * this.rttvar)
      : Math.ceil(TRANSPORT.rtoMul * this.srtt);
    return Math.min(TRANSPORT.rtoMax, Math.max(TRANSPORT.rtoMin, base));
  }

  /** A round trip of `r` ticks: the first sample sets the average and the deviation, later ones move them. */
  sample(r: number): void {
    if (this.sampled) {
      this.rttvar += TRANSPORT.rttvarGain * (Math.abs(this.srtt - r) - this.rttvar);
      this.srtt += TRANSPORT.rttGain * (r - this.srtt);
    } else {
      this.srtt = r;
      this.rttvar = r / 2;
      this.sampled = true;
    }
  }
}
