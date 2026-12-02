import type { Page } from "@playwright/test";

export async function watchFoldFeedback(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        let foldedAt: number | null = null;
        const visible = (element: Element): boolean =>
          element.getClientRects().length > 0 &&
          getComputedStyle(element).visibility !== "hidden";

        const observer = new MutationObserver(() => {
          if (
            foldedAt === null &&
            document.querySelector('.fold-view[data-fold-progress="1"]')
          ) {
            foldedAt = performance.now();
          }

          const feedback = [
            ...document.querySelectorAll(
              ".lesson-result-dialog[open], [data-net-classify-feedback]",
            ),
          ].find(visible);

          if (!feedback || foldedAt === null) return;

          observer.disconnect();
          window.clearTimeout(timeout);
          resolve(performance.now() - foldedAt);
        });

        const timeout = window.setTimeout(() => {
          observer.disconnect();
          reject(new Error("FOLD_FEEDBACK_TIMEOUT"));
        }, 9000);

        observer.observe(document.documentElement, {
          subtree: true,
          childList: true,
          attributes: true,
          attributeFilter: ["data-fold-progress", "open", "style", "class"],
        });
      }),
  );
}
