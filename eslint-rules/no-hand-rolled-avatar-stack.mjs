/**
 * ESLint rule: several people's faces are drawn by `AvatarStack`, never by hand.
 *
 * Stacks had been drawn three ways (a shared mobile FaceStack, two web
 * stacks written inline, and an unused ui-kit AvatarGroup), so the same idea
 * looked different on every surface. The owner asked for one reusable
 * component per platform (2026-12-20): `components/ui/avatar-stack.tsx` on
 * web and `shared/components/AvatarStack.tsx` on mobile.
 *
 * Flags:
 *  - a negative `marginLeft`, `marginStart` or `marginInlineStart` inside a
 *    `.map()` callback that also draws an avatar (an `*Avatar*` element, or
 *    a call to an avatar tone, initials or typography helper): faces
 *    overlapped by hand;
 *  - a Tailwind `-space-x-*` class in any string: overlapped children.
 *
 * The two components themselves are excluded in `eslint.config.mjs`.
 */

const MARGIN_KEYS = new Set(["marginLeft", "marginStart", "marginInlineStart"]);
const AVATAR_CALLS = new Set([
  "getAvatarTone",
  "useAvatarTone",
  "getAvatarInitials",
  "getAvatarTypography",
  "mobileAvatarText",
]);

function keyName(property) {
  if (property.computed) return null;
  if (property.key.type === "Identifier") return property.key.name;
  if (property.key.type === "Literal" && typeof property.key.value === "string") {
    return property.key.value;
  }
  return null;
}

function isNegative(node) {
  if (!node) return false;
  if (node.type === "UnaryExpression" && node.operator === "-") return true;
  if (node.type === "Literal" && typeof node.value === "number") return node.value < 0;
  // A spacing named for the overlap is negative by intent, whatever its sign here.
  if (node.type === "Identifier") return /overlap/i.test(node.name);
  if (node.type === "MemberExpression" && !node.computed)
    return /overlap/i.test(node.property.name);
  if (node.type === "ConditionalExpression") {
    return isNegative(node.consequent) || isNegative(node.alternate);
  }
  return false;
}

function jsxName(name) {
  if (name.type === "JSXIdentifier") return name.name;
  if (name.type === "JSXMemberExpression") return name.property.name;
  return "";
}

function walk(node, visit) {
  if (!node || typeof node.type !== "string") return;
  visit(node);
  for (const key of Object.keys(node)) {
    if (key === "parent") continue;
    const value = node[key];
    if (Array.isArray(value)) value.forEach((child) => walk(child, visit));
    else if (value && typeof value === "object") walk(value, visit);
  }
}

function inspectMapCallback(callback) {
  let drawsAvatar = false;
  const margins = [];
  walk(callback.body, (node) => {
    if (node.type === "JSXOpeningElement") {
      const name = jsxName(node.name);
      if (/Avatar/.test(name) && name !== "AvatarStack") drawsAvatar = true;
    } else if (node.type === "CallExpression" && node.callee.type === "Identifier") {
      if (AVATAR_CALLS.has(node.callee.name)) drawsAvatar = true;
    } else if (node.type === "Property" && MARGIN_KEYS.has(keyName(node))) {
      if (isNegative(node.value)) margins.push(node);
    }
  });
  return drawsAvatar ? margins : [];
}

const NEGATIVE_SPACE_X = /(^|\s)-space-x-/;

export const noHandRolledAvatarStack = {
  meta: {
    type: "suggestion",
    docs: {
      description: "Several people's faces are drawn by AvatarStack, never by hand.",
    },
    messages: {
      handRolled:
        "Faces overlapped by hand. Draw them with AvatarStack (web: @/components/ui/avatar-stack, mobile: shared/components/AvatarStack) and extend it if a surface needs something new.",
    },
    schema: [],
  },

  create(context) {
    const reported = new Set();
    return {
      CallExpression(node) {
        const callee = node.callee;
        if (
          callee.type !== "MemberExpression" ||
          callee.computed ||
          callee.property.name !== "map"
        ) {
          return;
        }
        const callback = node.arguments[0];
        if (
          !callback ||
          (callback.type !== "ArrowFunctionExpression" && callback.type !== "FunctionExpression")
        ) {
          return;
        }
        for (const margin of inspectMapCallback(callback)) {
          if (reported.has(margin)) continue;
          reported.add(margin);
          context.report({ node: margin, messageId: "handRolled" });
        }
      },
      Literal(node) {
        if (typeof node.value === "string" && NEGATIVE_SPACE_X.test(node.value)) {
          context.report({ node, messageId: "handRolled" });
        }
      },
      TemplateElement(node) {
        if (NEGATIVE_SPACE_X.test(node.value.cooked ?? "")) {
          context.report({ node, messageId: "handRolled" });
        }
      },
    };
  },
};
