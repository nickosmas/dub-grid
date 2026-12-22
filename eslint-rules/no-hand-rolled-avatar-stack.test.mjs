import { describe, it } from "node:test";
import { RuleTester } from "eslint";
import { noHandRolledAvatarStack } from "./no-hand-rolled-avatar-stack.mjs";

RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2022,
    sourceType: "module",
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
});

tester.run("no-hand-rolled-avatar-stack", noHandRolledAvatarStack, {
  valid: [
    "const a = <AvatarStack people={people} size={28} />;",
    // A negative margin with no avatar is not a stack.
    "const a = rows.map((row) => <span style={{ marginLeft: -6 }}>{row.name}</span>);",
    // Avatars in a list, side by side, are not a stack.
    "const a = people.map((p) => <PersonAvatar key={p.id} name={p.name} style={{ marginLeft: 8 }} />);",
    'const a = <div className="flex space-x-2" />;',
  ],
  invalid: [
    {
      code: "const a = people.map((p, i) => <PersonAvatar key={p.id} style={{ marginLeft: i === 0 ? 0 : -8 }} />);",
      errors: [{ messageId: "handRolled" }],
    },
    {
      code: "const a = faces.map((f, i) => { const tone = getAvatarTone(f.id); return <View style={{ marginLeft: -overlap, backgroundColor: tone.backgroundColor }} />; });",
      errors: [{ messageId: "handRolled" }],
    },
    {
      code: "const a = faces.map((f, i) => <View style={[i > 0 && { marginLeft: overlap }]}><Text style={mobileAvatarText(32)}>{f.initials}</Text></View>);",
      errors: [{ messageId: "handRolled" }],
    },
    {
      code: 'const a = <div className="flex -space-x-2" />;',
      errors: [{ messageId: "handRolled" }],
    },
    {
      code: 'const a = cn("group flex -space-x-2", className);',
      errors: [{ messageId: "handRolled" }],
    },
  ],
});
