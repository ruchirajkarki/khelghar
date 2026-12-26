/** Small drawings for the panels and the sky: a cloud, a wing, a bell, a clock, an arrow. */

interface Props {
  size?: number;
  className?: string;
}

const line = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.7,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

const Pic = ({ size = 20, className, children }: Props & { children: React.ReactNode }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} className={className} aria-hidden="true">
    {children}
  </svg>
);

/** A cloud with its head up: the whole flock came home. */
export const FlockMark = (p: Props) => (
  <Pic {...p}>
    <path
      {...line}
      d="M5.2 17.5a3.4 3.4 0 0 1-.5-6.7 4.6 4.6 0 0 1 7.7-3.1 3.2 3.2 0 0 1 3.1 1.6 2.7 2.7 0 0 1 4.8 1.4 2.4 2.4 0 0 1-1.6 3.6 3.2 3.2 0 0 1-3.2 3.2zM8 17.6v2.2M14.6 17.6v2.2"
    />
  </Pic>
);

export const SwiftMark = (p: Props) => (
  <Pic {...p}>
    <path
      {...line}
      d="M2.5 9.2c4-1.4 7-.6 9.4 2.4 2.6-3.6 5.8-4.6 9.6-3.4-3.4.6-5.8 2.6-7 5.8l1.5 4-3.7-2.7-3 3 .4-4.300C8.400 11.400 6 9.800 2.500 9.200z"
    />
  </Pic>
);

export const DoneMark = (p: Props) => (
  <Pic {...p}>
    <path
      {...line}
      d="M12 3.200c3.600 4.500 5.400 7.700 5.400 10.200a5.400 5.400 0 0 1-10.800 0C6.600 10.900 8.400 7.700 12 3.200zM9.600 14.200a2.600 2.600 0 0 0 2.200 2.400"
    />
  </Pic>
);

export const BellMark = (p: Props) => (
  <Pic {...p}>
    <path
      {...line}
      d="M5.500 17.500c1.600-1.600 1.900-3.300 2-6 .1-3.100 1.700-5.200 4.500-5.200s4.400 2.100 4.500 5.200c.1 2.700.4 4.400 2 6zM12 6.200V3.800M10.600 20a1.500 1.500 0 0 0 2.800 0"
    />
  </Pic>
);

/** The wing on the button: hold to beat. */
export const WingMark = ({ size = 34 }: Props) => (
  <svg viewBox="0 0 40 40" width={size} height={size} aria-hidden="true">
    <path
      {...line}
      strokeWidth={2.2}
      d="M5 13c8-5 17-6 30-3-2 3-4 5-7 6 1 .5 2 .6 4 .5-2 3-4.500 4.500-7.500 5 .8.6 1.800.9 3.200 1-2.500 2.500-5.200 3.400-8.200 3.200.4.800 1 1.300 2 1.800-6 1.500-12-1-14.500-7C6 18.500 5 16 5 13z"
    />
  </svg>
);
