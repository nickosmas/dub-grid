"use client";

import { use, useState, useSyncExternalStore } from "react";
import type pictures from "./captures/pictures.json";

type Pictures = typeof pictures;
export type PagePictureName = keyof Pictures;

const KEEP_SERVED = { __html: "" };
const subscribe = () => () => {};

let loading: Promise<Partial<Pictures>> | null = null;
function loadPictures() {
  loading ??= import("./captures/pictures.json").then(
    (module) => module.default,
    () => {
      loading = null;
      return {};
    },
  );
  return loading;
}

function servedMarkup(name: PagePictureName) {
  // Only the server's bundle keeps this branch.
  if (typeof window === "undefined") {
    return { __html: (require("./captures/pictures.json") as Pictures)[name] };
  }
  // Hydration leaves the markup in the document as it is.
  return KEEP_SERVED;
}

/**
 * One of the app's own screens, captured as markup (see captures/README.md), in
 * the page's HTML once. As a prop from the server it would be sent a second time
 * for hydration, which doubled the page. Someone who arrives by a link inside the
 * site has no HTML from the server, so then the pictures load first.
 */
export function PagePicture({ name, size }: { name: PagePictureName; size: string }) {
  const isServedNow = useSyncExternalStore(
    subscribe,
    () => false,
    () => true,
  );
  const [isServed] = useState(isServedNow);
  const [served] = useState(() => servedMarkup(name));
  const markup = isServed ? served : { __html: use(loadPictures())[name] ?? "" };

  return (
    <div
      className={`landing-picture landing-size-${size}`}
      suppressHydrationWarning
      dangerouslySetInnerHTML={markup}
    />
  );
}
