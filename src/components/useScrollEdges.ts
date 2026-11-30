import { RefObject, useEffect } from "react";

/** Set data-more-start and data-more-end while there is more to scroll to sideways. */
export function useScrollEdges(ref: RefObject<HTMLElement>) {
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const update = () => {
      const rest = element.scrollWidth - element.clientWidth - element.scrollLeft;
      element.toggleAttribute("data-more-start", element.scrollLeft > 1);
      element.toggleAttribute("data-more-end", rest > 1);
    };
    update();
    element.addEventListener("scroll", update, { passive: true });
    const sizes = new ResizeObserver(update);
    sizes.observe(element);
    // Selecting a topic changes its width, and adding one adds a button.
    const contents = new MutationObserver(update);
    contents.observe(element, { childList: true, subtree: true });
    return () => {
      element.removeEventListener("scroll", update);
      sizes.disconnect();
      contents.disconnect();
    };
  }, [ref]);
}
