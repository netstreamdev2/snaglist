import type { Metadata } from "next";
import { OffTheMap } from "@/components/brand/off-the-map";

export const metadata: Metadata = { title: "Off the map" };

/** Any address that isn't a page, or a record that's gone (notFound()). */
export default function NotFound() {
  return <OffTheMap />;
}
