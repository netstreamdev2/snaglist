import { useEffect, useRef, useState } from "react";
import { Pressable, Text, View, type GestureResponderEvent, type LayoutChangeEvent } from "react-native";
import Svg, { Line, Path } from "react-native-svg";
import * as Haptics from "@/lib/haptics";
import { PAD } from "@/lib/signoff";
import { color, font } from "@/lib/theme";

/*
 * A signature pad: the client signs with a finger. Strokes are kept in the
 * pad's own 600 × 220 space (whatever the screen width) and handed back as
 * SVG path data ("M x y L x y …"), so the signature is the same everywhere
 * it's shown. Sharp frame, a baseline with an ×, Clear.
 */

const r1 = (n: number) => Math.round(n * 10) / 10;

export function SignaturePad({ onChange, onActive, ink = color.ink }: { onChange: (path: string) => void; onActive?: (signing: boolean) => void; ink?: string }) {
  const [strokes, setStrokes] = useState<string[]>([]);
  const [live, setLive] = useState("");
  const scale = useRef(1);
  const current = useRef("");
  const last = useRef<{ x: number; y: number } | null>(null);
  const done = useRef(onChange);
  const active = useRef(onActive);
  useEffect(() => {
    done.current = onChange;
    active.current = onActive;
  });
  const all = useRef<string[]>([]);

  const point = (x: number, y: number) => ({ x: r1(Math.min(PAD.w, Math.max(0, x * scale.current))), y: r1(Math.min(PAD.h, Math.max(0, y * scale.current))) });

  // Where the pad sits on the page, taken when the finger lands. Moves are read
  // from pageX/pageY against it: locationX/Y can jump to another view's frame
  // mid-stroke, which turns straight lines into loops.
  const origin = useRef({ x: 0, y: 0 });
  const grant = (e: GestureResponderEvent) => {
    const n = e.nativeEvent;
    origin.current = { x: n.pageX - n.locationX, y: n.pageY - n.locationY };
    active.current?.(true);
    const p = point(n.locationX, n.locationY);
    last.current = p;
    current.current = `M${p.x} ${p.y}`;
    setLive(current.current);
    // true = the native ScrollView may not take this gesture over (Android).
    return true;
  };
  const move = (e: GestureResponderEvent) => {
    const p = point(e.nativeEvent.pageX - origin.current.x, e.nativeEvent.pageY - origin.current.y);
    const l = last.current;
    // Skip points closer than ~1.5 units: smaller data, same line.
    if (l && Math.abs(p.x - l.x) + Math.abs(p.y - l.y) < 1.5) return;
    last.current = p;
    current.current += ` L${p.x} ${p.y}`;
    setLive(current.current);
  };
  const release = () => {
    active.current?.(false);
    let d = current.current;
    // A tap is a dot.
    if (d && !d.includes("L") && last.current) d += ` L${r1(last.current.x + 0.5)} ${r1(last.current.y + 0.5)}`;
    if (d) {
      all.current = [...all.current, d];
      setStrokes(all.current);
      done.current(all.current.join(" "));
    }
    current.current = "";
    setLive("");
  };

  const onLayout = (e: LayoutChangeEvent) => {
    scale.current = PAD.w / Math.max(1, e.nativeEvent.layout.width);
  };
  const clear = () => {
    void Haptics.selectionAsync();
    all.current = [];
    setStrokes([]);
    done.current("");
  };
  const empty = strokes.length === 0 && !live;

  return (
    <View style={{ gap: 6 }}>
      <View onLayout={onLayout} onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true} onResponderTerminationRequest={() => false} onResponderGrant={grant} onResponderMove={move} onResponderRelease={release} onResponderTerminate={release} style={{ width: "100%", aspectRatio: PAD.w / PAD.h, borderWidth: 1.5, borderColor: empty ? color.sand400 : color.forest700, backgroundColor: "#fffdf8", borderRadius: 16 }}>
        <Svg width="100%" height="100%" viewBox={`0 0 ${PAD.w} ${PAD.h}`} pointerEvents="none">
          <Line x1={40} y1={170} x2={PAD.w - 40} y2={170} stroke={color.sand400} strokeWidth={1.5} />
          <Path d="M44 148 L60 164 M60 148 L44 164" stroke={color.sand500} strokeWidth={2.4} strokeLinecap="square" />
          {[...strokes, live].filter(Boolean).map((d, i) => (
            <Path key={i} d={d} stroke={ink} strokeWidth={3.4} fill="none" strokeLinecap="round" strokeLinejoin="round" />
          ))}
        </Svg>
        {empty && (
          <Text pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: "34%", textAlign: "center", fontFamily: font.displayItalic, fontSize: 22, color: color.sand500 }}>
            Sign here
          </Text>
        )}
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
        <Text style={{ fontFamily: font.ui, fontSize: 11.5, color: color.ink3 }}>Sign with your finger, above the line.</Text>
        <Pressable onPress={clear} disabled={empty} hitSlop={8} style={{ opacity: empty ? 0.35 : 1 }}>
          <Text style={{ fontFamily: font.uiSemibold, fontSize: 13, color: color.forest700 }}>Clear</Text>
        </Pressable>
      </View>
    </View>
  );
}
