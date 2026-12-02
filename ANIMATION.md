# Animation guidelines

Use motion to confirm an action, clarify a change in hierarchy, or guide attention to the next action. Preserve the À POINT palette, typography, content order, and keyboard behavior. A screen should work with every effect disabled.

## Choose an effect

Import the relevant module directly so a simple interaction does not bring a shader or GSAP into its route.

| Need                                     | Primitive                                                    | Where it fits                                                                                                                                                                                                                                                           |
| ---------------------------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Scroll-triggered entrance                | `ScrollReveal` from `@/components/animation/entrances`       | Reveal one below-the-fold group once. Keep the first viewport and form controls immediately readable.                                                                                                                                                                   |
| Floating or bounce                       | `AmbientMotion` with `effect="float"` or `effect="bounce"`   | Give a decorative illustration one short movement. Keep prices, labels, and primary actions still.                                                                                                                                                                      |
| Text reveal                              | `TextReveal`                                                 | Use inside a short heading. It preserves the original text for screen readers and selection.                                                                                                                                                                            |
| Stagger                                  | `Stagger` and `StaggerItem`                                  | Reveal a small set of peers. Keep the total stagger under roughly 300 ms.                                                                                                                                                                                               |
| Page transition                          | `PageTransition`                                             | Place around the content of a new route, or use a stable route key at the call site. Keep the shared header, router, focus handling, and scroll restoration outside.                                                                                                    |
| Parallax                                 | `Parallax` from `@/components/animation/parallax`            | Use on decorative media with room for the offset. It follows native scroll and is disabled on mobile-size viewports and with reduced motion.                                                                                                                            |
| Ripple                                   | `RippleButton` from `@/components/animation/interactions`    | Give immediate press feedback. Keyboard activation starts the ripple at the center.                                                                                                                                                                                     |
| Magnet or 3D hover                       | `MagneticButton` or `HoverTilt`                              | Use on a single secondary action or static card. The magnetic label moves inside a stable button hit area. Keep tilt away from dense lists and forms.                                                                                                                   |
| Interactive background                   | `InteractiveBackground`                                      | Add a soft pointer-following accent behind static content. Verify text contrast across the accent.                                                                                                                                                                      |
| Liquid, water waves, or image distortion | `ShaderSurface` from `@/components/animation/shader-surface` | Use one decorative surface. Choose `effect="liquid"`, `effect="water"`, or `effect="distortion"`. Water and distortion take a same-origin `imageSrc` and existing image `alt`. The shader loads on pointer hover, releases when offscreen, and keeps a static fallback. |

## Performance and accessibility

- Prefer CSS for simple state changes, Motion for React composition, GSAP for timelines or scroll-linked movement, and Paper Shaders for a deliberate WebGL treatment.
- Keep feedback around 120–220 ms and entrances around 300–450 ms. Animate opacity and transforms where possible. Avoid scroll hijacking, full-page blur, and several competing animations.
- Respect `prefers-reduced-motion` and fine-pointer detection. Keep focus rings, native controls, and meaningful status text. Motion can reinforce feedback while labels and status still communicate the state.
- Use a static image or color when WebGL is unavailable. Limit the number of canvases and pixel count. Profile on a midrange phone before allowing WebGL on touch devices.
- Verify with keyboard, touch, and reduced motion. Check at 320 px, a tablet breakpoint, and a full-width desktop. Confirm that the fallback and layout work before tuning motion.

## Registry workflow

The project MCP server is `animation-registries`. It reaches React Bits, Magic UI, and shadcn/ui through the official shadcn server. Start a fresh Codex session in the project to load the MCP entry and make the installed skills available. [React Bits MCP](https://reactbits.dev/get-started/mcp) · [Magic UI MCP](https://magicui.design/docs/mcp) · [shadcn MCP](https://ui.shadcn.com/docs/mcp)

1. Ask Codex to search `@react-bits` or `@magicui` for a specific effect. Look for an existing primitive here before bringing in another implementation.
2. Preview the install with the pinned CLI and inspect the source, CSS, and dependency changes.

   ```bash
   npm exec -- shadcn add @react-bits/Magnet-TS-CSS --dry-run
   npm exec -- shadcn add @magicui/blur-fade --dry-run
   ```

3. Remove `--dry-run` to install an item when integrating it. Prefer TypeScript/CSS variants for React Bits. Tailwind-based components can opt into `src/app/registry-utilities.css` from a dedicated layout or surface entry after review. The stylesheet omits Tailwind's global reset. Check the diff for registry-supplied theme rules before importing it.
4. Retain license notices in copied sources. Use the project-local GSAP and frontend-design skills for implementation guidance and verify the result against this project's conventions.

## Example

```tsx
import { ScrollReveal } from "@/components/animation/entrances";

export function FeatureIntro() {
  return (
    <ScrollReveal>
      <h2>Bữa ăn bắt đầu trước khi bật bếp.</h2>
    </ScrollReveal>
  );
}
```
