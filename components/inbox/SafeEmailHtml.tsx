"use client";

import { createElement, useMemo, type ReactNode } from "react";

import {
  DROPPED_EMAIL_TAGS,
  SAFE_EMAIL_TAGS,
  safeLinkHref,
} from "@/lib/safe-html";

const ELEMENT_NODE = 1;
const TEXT_NODE = 3;
/** Stops a hostile message from building an enormous tree. */
const MAX_NODES = 5000;

function convert(node: Node, key: string, budget: { left: number }): ReactNode {
  if (budget.left <= 0) return null;
  budget.left -= 1;

  if (node.nodeType === TEXT_NODE) {
    return node.textContent;
  }
  if (node.nodeType !== ELEMENT_NODE) {
    return null;
  }

  const el = node as Element;
  const tag = el.tagName.toLowerCase();
  if (DROPPED_EMAIL_TAGS.has(tag)) {
    return null;
  }

  const children = Array.from(el.childNodes).map((child, i) =>
    convert(child, `${key}.${i}`, budget),
  );

  if (!SAFE_EMAIL_TAGS.has(tag)) {
    // Unknown wrapper (font, center, img…): keep the words, drop the element.
    return createElement("span", { key }, ...children);
  }
  if (tag === "br" || tag === "hr") {
    return createElement(tag, { key });
  }
  if (tag === "a") {
    const href = safeLinkHref(el.getAttribute("href"));
    if (!href) {
      return createElement("span", { key }, ...children);
    }
    return createElement(
      "a",
      { key, href, target: "_blank", rel: "noopener noreferrer nofollow" },
      ...children,
    );
  }
  // No attributes are copied: no styles, classes, ids or event handlers.
  return createElement(tag, { key }, ...children);
}

/**
 * Shows the HTML body of an email without trusting it. The markup is parsed
 * into an inert document and rebuilt from an allowlist of plain formatting
 * tags, so scripts, event handlers, images and forms never reach the page.
 */
export function SafeEmailHtml({
  html,
  className,
}: {
  html: string;
  className?: string;
}) {
  const content = useMemo<ReactNode>(() => {
    if (typeof DOMParser === "undefined") {
      return null;
    }
    const doc = new DOMParser().parseFromString(html, "text/html");
    const budget = { left: MAX_NODES };
    return Array.from(doc.body.childNodes).map((child, i) =>
      convert(child, String(i), budget),
    );
  }, [html]);

  return (
    <div className={className} suppressHydrationWarning>
      {content}
    </div>
  );
}
