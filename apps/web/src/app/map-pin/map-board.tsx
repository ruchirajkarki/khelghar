"use client";

import {
  BOARD_HEIGHT,
  BOARD_WIDTH,
  type Borders,
  districtOf,
  fromBoard,
  type LonLat,
  NEPAL_MAP,
  svgPath,
  type Target,
  toBoard,
} from "@khelghar/map-pin";
/**
 * The blank map of Nepal you drop pins on. Plain SVG drawn from
 * @khelghar/map-pin's map data; every colour comes from the theme's CSS
 * variables. Tap (or click) to place your pin; zoom with the buttons, the
 * mouse wheel or a pinch-free double tap, and drag to move around.
 */
import { type PointerEvent, useMemo, useRef, useState, type WheelEvent } from "react";
import { StageFit, useGameStage } from "@/components/game-stage";
import { useAtlas } from "@/lib/art/dom";

const PAD = 12;
const ZOOMS = [1, 1.6, 2.5, 4];

// Drawn once: the paths never change.
let paths: { outline: string; provinces: string; districts: { id: string; d: string }[] } | null =
  null;
function mapPaths() {
  paths ??= {
    outline: svgPath(NEPAL_MAP.outline),
    provinces: NEPAL_MAP.provinces.map((p) => svgPath(p.polygons)).join(""),
    districts: NEPAL_MAP.districts.map((d) => ({ id: d.id, d: svgPath(d.polygons) })),
  };
  return paths;
}

export interface BoardPin {
  at: LonLat;
  label: string;
  kind: "you" | "other";
}

export function MapBoard({
  borders,
  pending,
  answer,
  pins = [],
  onPick,
  disabled,
}: {
  borders: Borders;
  /** Your pin, not yet locked in (or locked in, while waiting). */
  pending?: LonLat | null;
  /** After a place closes: where it was. */
  answer?: Target | null;
  /** Everyone's pins after a place closes. */
  pins?: BoardPin[];
  onPick?: (at: LonLat) => void;
  disabled?: boolean;
}) {
  const { full } = useGameStage();
  const p = mapPaths();
  const svgRef = useRef<SVGSVGElement>(null);
  const [zoomIx, setZoomIx] = useState(0);
  const [center, setCenter] = useState<[number, number]>([BOARD_WIDTH / 2, BOARD_HEIGHT / 2]);
  const drag = useRef<{ x: number; y: number; cx: number; cy: number; moved: boolean } | null>(
    null,
  );

  const zoom = ZOOMS[zoomIx];
  const vw = (BOARD_WIDTH + PAD * 2) / zoom;
  const vh = (BOARD_HEIGHT + PAD * 2) / zoom;
  const clampCenter = ([x, y]: [number, number], z = zoom): [number, number] => {
    const hw = (BOARD_WIDTH + PAD * 2) / z / 2;
    const hh = (BOARD_HEIGHT + PAD * 2) / z / 2;
    return [
      Math.min(Math.max(x, hw - PAD), BOARD_WIDTH + PAD - hw),
      Math.min(Math.max(y, hh - PAD), BOARD_HEIGHT + PAD - hh),
    ];
  };
  const [cx, cy] = clampCenter(center);
  const viewBox = `${cx - vw / 2} ${cy - vh / 2} ${vw} ${vh}`;
  const unit = 1 / zoom; // keeps pins and lines the same size on screen

  const toSvg = (clientX: number, clientY: number): [number, number] | null => {
    const svg = svgRef.current;
    const m = svg?.getScreenCTM();
    if (!svg || !m) return null;
    const pt = new DOMPoint(clientX, clientY).matrixTransform(m.inverse());
    return [pt.x, pt.y];
  };

  const setZoom = (ix: number, focus?: [number, number]) => {
    const next = Math.max(0, Math.min(ZOOMS.length - 1, ix));
    if (next === zoomIx) return;
    setZoomIx(next);
    setCenter(clampCenter(focus ?? [cx, cy], ZOOMS[next]));
  };

  const onPointerDown = (e: PointerEvent<SVGSVGElement>) => {
    drag.current = { x: e.clientX, y: e.clientY, cx, cy, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    const svg = svgRef.current;
    if (!d || !svg) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 8) return;
    d.moved = true;
    if (zoom === 1) return;
    const perPx = vw / svg.clientWidth;
    setCenter(clampCenter([d.cx - dx * perPx, d.cy - dy * perPx]));
  };
  const onPointerUp = (e: PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.moved || disabled || !onPick) return;
    const pt = toSvg(e.clientX, e.clientY);
    if (pt) onPick(fromBoard(pt[0], pt[1]));
  };
  const onWheel = (e: WheelEvent<SVGSVGElement>) => {
    const pt = toSvg(e.clientX, e.clientY);
    setZoom(zoomIx + (e.deltaY < 0 ? 1 : -1), pt ?? undefined);
  };

  const answerDistrict = answer ? districtOf(answer) : undefined;
  const answerPath = useMemo(
    () => (answerDistrict ? svgPath(answerDistrict.polygons) : null),
    [answerDistrict],
  );

  return (
    <StageFit
      ratio={(BOARD_WIDTH + PAD * 2) / (BOARD_HEIGHT + PAD * 2)}
      reserve="15rem"
      normalClassName="relative"
      className="relative"
    >
      <svg
        ref={svgRef}
        viewBox={viewBox}
        className={`block touch-none select-none ${full ? "h-full w-full" : "w-full"} ${onPick && !disabled ? "cursor-crosshair" : ""}`}
        style={
          full ? undefined : { aspectRatio: `${BOARD_WIDTH + PAD * 2} / ${BOARD_HEIGHT + PAD * 2}` }
        }
        role="img"
        aria-label="Map of Nepal. Tap where the place is."
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => (drag.current = null)}
        onWheel={onWheel}
        onDoubleClick={(e) => setZoom(zoomIx + 1, toSvg(e.clientX, e.clientY) ?? undefined)}
      >
        <path d={p.outline} fill="var(--k-surface-2)" />
        {answerPath && <path d={answerPath} fill="var(--k-accent)" fillOpacity={0.35} />}
        {borders === "districts" && (
          <g fill="none" stroke="var(--k-border)" strokeWidth={0.6 * unit} strokeLinejoin="round">
            {p.districts.map((d) => (
              <path key={d.id} d={d.d} />
            ))}
          </g>
        )}
        {borders !== "none" && (
          <path
            d={p.provinces}
            fill="none"
            stroke="var(--k-muted)"
            strokeOpacity={0.6}
            strokeWidth={1.1 * unit}
            strokeLinejoin="round"
          />
        )}
        {answerPath && (
          <path d={answerPath} fill="none" stroke="var(--k-accent)" strokeWidth={1.6 * unit} />
        )}
        <path
          d={p.outline}
          fill="none"
          stroke="var(--k-text)"
          strokeWidth={1.6 * unit}
          strokeLinejoin="round"
        />

        {answer &&
          pins.map((pin, i) => {
            const [x, y] = toBoard(pin.at);
            const [ax, ay] = toBoard(answer.at);
            return answerDistrict ? null : (
              <line
                key={`l${i}`}
                x1={x}
                y1={y}
                x2={ax}
                y2={ay}
                stroke={pin.kind === "you" ? "var(--k-accent)" : "var(--k-muted)"}
                strokeWidth={1.2 * unit}
                strokeDasharray={`${4 * unit} ${3 * unit}`}
              />
            );
          })}
        {pins.map((pin, i) => (
          <PinMark key={i} at={pin.at} unit={unit} label={pin.label} you={pin.kind === "you"} />
        ))}
        {pending && !answer && <PinMark at={pending} unit={unit} you label="" />}
        {answer && <AnswerMark at={answer.at} unit={unit} />}
      </svg>

      <div className="absolute right-2 top-2 flex flex-col gap-1">
        <ZoomButton
          label="Zoom in"
          onClick={() => setZoom(zoomIx + 1)}
          disabled={zoomIx === ZOOMS.length - 1}
        >
          +
        </ZoomButton>
        <ZoomButton label="Zoom out" onClick={() => setZoom(zoomIx - 1)} disabled={zoomIx === 0}>
          −
        </ZoomButton>
      </div>
    </StageFit>
  );
}

function ZoomButton({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled: boolean;
  children: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="h-9 w-9 rounded-full bg-surface text-lg font-bold text-fg ring-1 ring-line transition hover:opacity-80 disabled:opacity-30"
    >
      {children}
    </button>
  );
}

function PinMark({
  at,
  unit,
  label,
  you,
}: {
  at: LonLat;
  unit: number;
  label: string;
  you: boolean;
}) {
  const [x, y] = toBoard(at);
  const r = (you ? 6 : 5) * unit;
  const atlas = useAtlas("map-pin");
  const f = you ? atlas?.frames.pin : undefined;
  return (
    <g transform={`translate(${x} ${y})`} pointerEvents="none">
      {atlas && f ? (
        // Your pin as the painted pin picture (lib/art), its point on the spot.
        <svg
          x={-r * 1.1}
          y={-r * 3.1}
          width={r * 2.2}
          height={r * 3.1}
          viewBox={`${f.x} ${f.y} ${f.w} ${f.h}`}
          preserveAspectRatio="xMidYMax meet"
        >
          <image href={atlas.url} width={atlas.w} height={atlas.h} />
        </svg>
      ) : (
        <path
          d={`M0 0 L${-r * 0.7} ${-r * 1.6} A${r} ${r} 0 1 1 ${r * 0.7} ${-r * 1.6} Z`}
          fill={you ? "var(--k-accent)" : "var(--k-muted)"}
          stroke="var(--k-bg)"
          strokeWidth={1 * unit}
        />
      )}
      {!(atlas && f) && <circle cy={-r * 2.1} r={r * 0.35} fill="var(--k-bg)" />}
      {label && (
        <text
          y={-r * 3.4}
          textAnchor="middle"
          fontSize={11 * unit}
          fontWeight={700}
          fill="var(--k-text)"
          stroke="var(--k-bg)"
          strokeWidth={3 * unit}
          paintOrder="stroke"
        >
          {label}
        </text>
      )}
    </g>
  );
}

function AnswerMark({ at, unit }: { at: LonLat; unit: number }) {
  const [x, y] = toBoard(at);
  const s = 7 * unit;
  // A small flag on a pole.
  return (
    <g transform={`translate(${x} ${y})`} pointerEvents="none">
      <line y2={-s * 2.6} stroke="var(--k-text)" strokeWidth={1.6 * unit} />
      <path d={`M0 ${-s * 2.6} L${s * 1.6} ${-s * 2.15} L0 ${-s * 1.7} Z`} fill="var(--k-danger)" />
      <circle r={2.2 * unit} fill="var(--k-text)" />
    </g>
  );
}
