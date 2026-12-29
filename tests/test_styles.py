#!/usr/bin/env python3
"""styles/glass.css: Settings → "Motion & animations" owns every decorative effect. These rules are what makes "off" a
calm, flat, still board; losing one quietly brings an effect back with the switch off. (A Python test because the
TypeScript build has no Node types, so a vitest test cannot read a stylesheet from disk.)"""
import os
import re
import unittest

CSS = open(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "src", "styles", "glass.css"), encoding="utf-8").read()


class MotionSwitchOff(unittest.TestCase):
    def test_drops_the_glass(self):
        block = CSS[CSS.index("html.jb-no-anim {"):CSS.index("html.dark.jb-no-anim {")]
        for token in ("--surface-solid: #ffffff", "--glass-sheen: none", "--glass-grain: none", "--glass-reflect: none", "--rim: none"):
            self.assertIn(token, block)
        self.assertRegex(CSS, r"html\.dark\.jb-no-anim \{[^}]*--surface-solid: #")
        self.assertRegex(CSS, r"html\.jb-no-anim \*,[\s\S]*?backdrop-filter: none !important")
        self.assertRegex(CSS, r"html\.jb-no-anim body \{\s*background: var\(--bg\)")

    def test_stops_hover_and_tap_lifts(self):
        # framer-motion writes them as an inline transform and, with animations skipped, would still snap to them.
        self.assertIn("html.jb-no-anim :is(button, a, [role='button'])[style*='transform'] {\n  transform: none !important;", CSS)
        self.assertRegex(CSS, r"html\.jb-no-anim \.glass-interactive::after \{\s*display: none")

    def test_every_decorative_token_is_switched_off(self):
        # A new --glass-* token must be set to none in the off block too.
        tokens = set(re.findall(r"(--glass-(?!blur|sat)[a-z-]+):", CSS[:CSS.index(".dark {")]))
        block = CSS[CSS.index("html.jb-no-anim {"):CSS.index("html.dark.jb-no-anim {")]
        self.assertTrue(tokens)
        for t in tokens:
            self.assertIn(f"{t}: none", block, t)

    def test_matte_finish_stays_out_of_the_readable_fallbacks(self):
        reduced = CSS[CSS.index("@media (prefers-reduced-transparency"):CSS.index("@supports not")]
        self.assertIn("--glass-grain: none", reduced)
        self.assertIn("--glass-reflect: none", reduced)



ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INDEX = open(os.path.join(ROOT, "src", "styles", "index.css"), encoding="utf-8").read()
BRAND = open(os.path.join(ROOT, "src", "lib", "brand.ts"), encoding="utf-8").read()


def brand_value(name):
    """A gradient or glow from src/lib/brand.ts, built the way the TS builds it (stops objects → template strings)."""
    stops = {k: dict(re.findall(r"(\w+): '(#[0-9a-f]{6})'", body)) for k, body in re.findall(r"export const (\w+_STOPS) = \{([^}]*)\}", BRAND)}
    literal = re.search(rf"export const {name} =\s*'([^']*)'", BRAND)
    if literal:
        return literal.group(1)
    tpl = re.search(rf"export const {name} = `([^`]*)`", BRAND).group(1)
    return re.sub(r"\$\{(\w+_STOPS)\.(\w+)\}", lambda m: stops[m.group(1)][m.group(2)], tpl)


class FlowButtons(unittest.TestCase):
    """.jb-flow-btn (styles/index.css) is the brand gradient on every primary button — its values must be brand.ts's."""
    BLOCK = INDEX[INDEX.index(".jb-flow-btn {"):INDEX.index("}\n}\n", INDEX.index("@media (hover: hover) and (pointer: fine) {\n  .jb-flow-btn")) + 4]

    def test_wears_the_brand_values(self):
        for name in ("FLOW", "FLOW_HOVER", "FLOW_GLOW", "FLOW_GLOW_HOVER"):
            self.assertIn(brand_value(name), self.BLOCK, name)

    def test_hover_is_pointer_only_and_composited(self):
        self.assertIn("@media (hover: hover) and (pointer: fine) {\n  .jb-flow-btn:not(:disabled):hover::before { opacity: 1; }", self.BLOCK)
        self.assertIn("transition: opacity 160ms ease;", self.BLOCK)
        self.assertIn("transition: box-shadow 160ms ease;", self.BLOCK)
        self.assertNotRegex(self.BLOCK, r"transition:\s*all|background-position|filter:")

    def test_leaves_the_pdf_decks_flow_class_alone(self):
        # .jb-flow (no -btn) is the PR report deck's layout class; the button rules must never select it.
        self.assertNotRegex(self.BLOCK, r"\.jb-flow(?!-btn)")


class ProseFollowsTextSize(unittest.TestCase):
    """Ticket prose (.prose-mini) follows the browser's text size on the board, like every label (rem; the class half is
    src/tests/dynamicType.test.ts). The PDF deck renders through the same class and is paper, sized on purpose — it keeps
    the base rule's px."""

    def test_board_prose_is_rem(self):
        self.assertRegex(INDEX, r"\.prose-mini:not\(\.jb-pdf \*\) \{\s*font-size: 0\.84375rem;\s*\}")

    def test_deck_prose_keeps_its_print_size(self):
        self.assertRegex(INDEX, r"\n\.prose-mini \{\s*font-size: 13\.5px;")


class ResponseAndType(unittest.TestCase):
    """apple-design §1 and §15 in styles/index.css."""
    BASE = INDEX[INDEX.index("/* ── Response on pointer-down"):INDEX.index("/* Settings → \"Motion & animations\" off.")]

    def test_every_press_answers_at_once(self):
        self.assertIn("@layer base {", self.BASE)  # a component's own pressed state still wins
        self.assertIn("touch-action: manipulation;", self.BASE)
        self.assertRegex(self.BASE, r":where\(button, \[role='button'\], summary\):not\(:disabled\):not\(\[draggable='true'\]\):active \{\s*opacity: 0\.8;")
        # No transition here: it would replace every button's own transition list, and the press must not wait.
        self.assertNotIn("transition", self.BASE.split("@layer base {", 1)[1])

    def test_the_platform_font_leads(self):
        font = re.search(r"--font-sans: ([^;]+);", INDEX).group(1)
        self.assertTrue(font.startswith("ui-sans-serif, system-ui"), font)
        self.assertNotIn("Inter", font)
        self.assertIn("font-optical-sizing: auto;", INDEX[INDEX.index("body {"):INDEX.index("}", INDEX.index("body {"))])



STYLES = {os.path.basename(f): open(f, encoding="utf-8").read() for f in sorted(__import__("glob").glob(os.path.join(ROOT, "src", "styles", "*.css")))}


def without_comments(css):
    return re.sub(r"/\*.*?\*/", "", css, flags=re.S)


class NeverShip(unittest.TestCase):
    """The animate skill's "never ship" rules, for the stylesheets. src/lib/motion.test.ts scans the .tsx files; vitest reads a
    .css file as an empty string, so the stylesheet half of those checks lives here."""

    def test_reads_every_stylesheet(self):
        self.assertGreaterEqual(len(STYLES), 4)
        for name, css in STYLES.items():
            self.assertGreater(len(css), 100, name)

    def test_no_transition_all_no_ease_in_no_scale_zero(self):
        for name, css in STYLES.items():
            code = without_comments(css)
            self.assertNotRegex(code, r"transition(-property)?:\s*all\b", name)
            self.assertNotRegex(code, r"\bease-in\b(?!-out)", name)
            self.assertNotRegex(code, r"scale\(0\)|\bscale:\s*0\s*[;}]", name)

    def test_hover_movement_is_pointer_only(self):
        # A :hover rule that moves something must sit inside @media (hover: hover) and (pointer: fine) — a tap fires a false
        # hover and would leave it stuck — unless it is a Motion-off reset that moves nothing back (translate/scale: none).
        for name, css in STYLES.items():
            code = without_comments(css)
            for m in re.finditer(r"([^{}]*:hover[^{}]*)\{([^{}]*)\}", code):
                body = m.group(2)
                moves = re.search(r"\b(translate|transform|scale|rotate)\s*:\s*(?!none\b)[^\s;]", body)
                if not moves:
                    continue
                before = code[:m.start()]
                media = [mm for mm in re.finditer(r"@media[^{]*\{", before)
                         if before[mm.end():].count("{") >= before[mm.end():].count("}")]
                self.assertTrue(any("hover: hover" in mm.group(0) for mm in media), f"{name}: {m.group(1).strip()[-60:]}")


if __name__ == "__main__":
    unittest.main()
